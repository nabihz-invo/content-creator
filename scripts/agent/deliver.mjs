#!/usr/bin/env node
/**
 * Render and deliver (P8-T26). A customer company's final approval files a render_deliver request;
 * this script does it without a Claude session, and the agent tick runs it every 30 minutes:
 *
 *   node --env-file=workers/.env scripts/agent/deliver.mjs --all [--dry-run]
 *   node --env-file=workers/.env scripts/agent/deliver.mjs <request-id> [--worker "session@PC"]
 *
 * For each request: renders the approved pages / reels into the post's final/ folder
 * (render-approved.mjs --project), uploads each finished file to R2 as a delivery file of the post and
 * language, plus one zip of the post (pictures / videos per language and the captions, if it fits the
 * 60 MB cap), removes the post's older delivered files, then delivery_complete: one unit per language
 * is consumed (D5), the post becomes Ready for the company and the "post ready" email follows
 * (P8-T22). Delivered files are kept 90 days (r2.mjs clean).
 * Company isolation (D11): the post's folder must be inside its company's folder, and every R2 key
 * inside the company's prefix.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { hostname } from "node:os";
import { basename, join } from "node:path";
import { crc32 } from "node:zlib";
import { pathToFileURL } from "node:url";
import { assertInsideCompany, assertR2Key, assertSameCompany } from "../lib/company-scope.mjs";
import { r2FromEnv } from "../r2/s3.mjs";
import { api, mimeOf, postDirFromSource, REPO, rpc, sha256 } from "../html/lib.mjs";

const ZIP_CAP = 60 * 1024 * 1024; // file_request_upload's cap for a delivery zip
const CAPTIONS = ["caption_en.txt", "caption_ar.txt", "caption.txt", "hashtags.txt"];

/** A plain (stored) zip: the pictures and videos are compressed already. Names are UTF-8. */
export function zip(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const n = Buffer.from(name, "utf8");
    const crc = crc32(data) >>> 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(0, 8); // stored
    head.writeUInt32LE(0x00210000, 10); // 1980-01-01 00:00
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(n.length, 26);
    locals.push(head, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(0, 10);
    c.writeUInt32LE(0x00210000, 12);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

let store = null;
async function upload(project, name, buf, mime, language) {
  const f = await rpc("file_request_upload", {
    p_actor: null,
    p_workspace_id: project.workspace_id,
    p_kind: "delivery",
    p_file_name: name,
    p_mime_type: mime,
    p_size: buf.length,
    p_brand_id: project.brand_id,
    p_project_id: project.id,
    p_code: null,
    p_language: language,
    p_checksum: sha256(buf),
  });
  assertR2Key(project.workspace_id, f.r2_key); // company guard (P8-T08)
  store ??= r2FromEnv();
  await store.put(f.r2_key, buf, mime);
  return rpc("file_mark_ready", { p_actor: null, p_file_id: f.id, p_actual_size: await store.size(f.r2_key) });
}

/** One claimed render_deliver request, start to finish. Returns a short summary. */
export async function deliverRequest(r, worker, log = console.log) {
  try {
    if (r.kind !== "render_deliver" || !r.project_id) throw new Error("not a render_deliver request for a post");
    const [project] = await api(
      `/rest/v1/content_projects?id=eq.${r.project_id}&select=id,title,status,workspace_id,brand_id,source_metadata`,
    );
    assertSameCompany(r.workspace_id, project, "post");
    if (project.status !== "ready_to_publish" || project.source_metadata?.review?.status !== "approved")
      throw new Error(`the post is ${project.status}, not approved; publish it again and wait for the approval`);
    const [company] = await api(`/rest/v1/workspaces?id=eq.${project.workspace_id}&select=slug`);
    const [page] = await api(
      `/rest/v1/imported_media?project_id=eq.${project.id}&kind=eq.html&select=metadata&limit=1`,
    );
    if (!page?.metadata?.source) throw new Error("the post has no published pages");
    const dir = assertInsideCompany(company.slug, postDirFromSource(page.metadata.source));
    const id = project.source_metadata?.plan_id ?? `P-${project.id.slice(0, 8)}`;

    // 1. Render (skipped when final/ already holds this approval's files)
    const res = spawnSync(
      process.execPath,
      [join(REPO, "scripts/html/render-approved.mjs"), "--project", project.id],
      { cwd: REPO, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", env: process.env },
    );
    if (res.status) throw new Error(`render failed: ${(res.stderr || res.stdout).trim().split("\n").slice(-3).join(" ")}`);
    const final = join(dir, "final");
    const manifest = JSON.parse(readFileSync(join(final, "approved.json"), "utf8"));
    if (manifest.project_id !== project.id) throw new Error("final/approved.json belongs to another post");

    // 2. The finished files of this approval only (not leftovers in final/)
    const files = [
      ...manifest.pages.map((p) => ({
        language: p.language,
        path: join(final, p.language, `slide-${String(p.slide).padStart(2, "0")}.png`),
      })),
      ...(manifest.reels ?? []).map((x) => ({
        language: x.language,
        path: join(final, x.language, `${id}_${x.language.toUpperCase()}.mp4`),
      })),
    ];
    for (const f of files) if (!existsSync(f.path)) throw new Error(`missing ${f.path}`);
    const languages = [...new Set(files.map((f) => f.language))];

    // 3. Upload: each file, then the zip with the captions
    const kept = [];
    for (const f of files) {
      const name = basename(f.path);
      kept.push((await upload(project, name, readFileSync(f.path), mimeOf(f.path), f.language)).id);
    }
    const entries = files.map((f) => ({ name: `${f.language}/${basename(f.path)}`, data: readFileSync(f.path) }));
    for (const c of CAPTIONS) if (existsSync(join(dir, c))) entries.push({ name: c, data: readFileSync(join(dir, c)) });
    const total = entries.reduce((a, e) => a + e.data.length, 0);
    let zipNote = "no zip (over 60 MB)";
    if (total < ZIP_CAP - 1024 * 1024) {
      const z = zip(entries);
      kept.push((await upload(project, `${id}.zip`, z, "application/zip", null)).id);
      zipNote = `zip ${(z.length / 1e6).toFixed(1)} MB`;
    }

    // 4. Older deliveries of this post go
    const old = await api(
      `/rest/v1/files?project_id=eq.${project.id}&kind=eq.delivery&status=eq.ready&select=id,workspace_id,r2_key`,
    );
    for (const o of old.filter((o) => !kept.includes(o.id))) {
      assertR2Key(o.workspace_id, o.r2_key);
      store ??= r2FromEnv();
      await store.remove(o.r2_key);
      await rpc("file_mark_removed", { p_file_id: o.id, p_status: "deleted" });
    }

    // 5. Delivered: units consumed, the post is Ready, the request done
    await rpc("delivery_complete", { p_request_id: r.id, p_languages: languages });
    const summary = `${id}: ${files.length} file(s) in ${languages.join("+")}, ${zipNote}`;
    await rpc("agent_done", { p_id: r.id, p_worker: worker, p_result: { files: kept, languages } });
    log(`delivered ${summary}`);
    return summary;
  } catch (e) {
    log(`delivery failed for ${r.id}: ${e.message}`);
    await rpc("agent_fail", { p_id: r.id, p_worker: worker, p_error: String(e.message).slice(0, 1900), p_retry: false });
    return null;
  }
}

/** Every open render_deliver request, oldest first (the agent tick). Returns how many were delivered. */
export async function runDeliveries({ dryRun = false, log = console.log } = {}) {
  if (dryRun) {
    const open = await api("/rest/v1/agent_requests?kind=eq.render_deliver&status=eq.open&select=id");
    if (open.length) log(`deliveries: ${open.length} waiting (dry run)`);
    return 0;
  }
  const worker = `deliver@${hostname()}`;
  let n = 0;
  for (let i = 0; i < 50; i++) {
    const [r] = await rpc("agent_claim", { p_worker: worker, p_workspace_id: null, p_kinds: ["render_deliver"], p_lease_minutes: 60 });
    if (!r) break;
    if (await deliverRequest(r, worker, log)) n++;
  }
  return n;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const argv = process.argv.slice(2);
  const opt = (k) => {
    const i = argv.indexOf(`--${k}`);
    return i < 0 ? undefined : argv[i + 1];
  };
  try {
    if (argv.includes("--all")) {
      await runDeliveries({ dryRun: argv.includes("--dry-run") });
    } else if (/^[0-9a-f-]{36}$/.test(argv[0] ?? "")) {
      const worker = opt("worker") ?? `session@${hostname()}`;
      const [r] = await api(`/rest/v1/agent_requests?id=eq.${argv[0]}&select=*`);
      if (!r || r.status !== "working" || r.locked_by !== worker)
        throw new Error(`claim it first: queue.mjs claim --kind render_deliver (worker ${worker})`);
      if (!(await deliverRequest(r, worker))) process.exit(1);
    } else {
      console.log("usage: deliver.mjs --all [--dry-run] | deliver.mjs <request-id> [--worker NAME]");
      process.exit(2);
    }
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
}
