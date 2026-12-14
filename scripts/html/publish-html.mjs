#!/usr/bin/env node
/**
 * HTML posts → the CRM (P5-T25). Replaces finished-posts.mjs for posts built from source HTML.
 *
 *   node --env-file=workers/.env scripts/html/publish-html.mjs --only IDEA-054,IDEA-060 [--dry-run] [--keep-files]
 *
 * For each plan ID: finds content/posts/<month>/<ID>_<slug>/source/*.html, bundles every page
 * (lib.mjs → bundlePage) and saves each page as text in an imported_media row of kind 'html' (one per
 * language and slide), with the captions / hashtags from caption_en.txt, caption_ar.txt, caption.txt,
 * hashtags.txt. Nothing goes to Supabase Storage (P8-T05).
 * Pictures, fonts and sounds are page files on R2 (files, kind 'asset'), stored once per brand under
 * companies/<company>/asset/…: a file with the same checksum is reused; big pictures also get a
 * small WebP copy (code thumb:<file id>) for the CRM grids. Pages point at them with @@file:<id>@@.
 * Then, unless --keep-files: the post's old PNG / MP4 rows and pages that no longer exist are removed
 * (an old page's Storage file with them), and page files no page uses any more are removed from R2.
 * A changed page puts the post back in review (P5-T18 trigger); unchanged pages are not saved again.
 * Reels (reel.html) are still uploaded as a preview MP4 to Storage until P8-T34 reviews them as HTML.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve as resolvePath } from "node:path";
import { assertInsideCompany, assertR2Key, foreignReferences } from "../lib/company-scope.mjs";
import { r2FromEnv } from "../r2/s3.mjs";
import { makeThumb, putThumb, wantsThumb } from "../thumbs/lib.mjs";
import {
  CONTENT,
  PAGE_MIME,
  api,
  bundlePage,
  fileToken,
  mimeOf,
  postFolder,
  postPages,
  purgeQueue,
  rpc,
  sha256,
  upload,
} from "./lib.mjs";

const argv = process.argv.slice(2);
const opt = (k) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? undefined : argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true;
};
// A company's post (P8-T24): --project <post id> --dir <its folder under content/clients/<company>/>.
const oneProject = typeof opt("project") === "string" ? opt("project") : null;
const oneDir = typeof opt("dir") === "string" ? resolvePath(opt("dir")) : null;
const ids = oneProject
  ? [basename(oneDir ?? "").split("_")[0]]
  : typeof opt("only") === "string"
    ? opt("only")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
const dry = Boolean(opt("dry-run"));
const keepFiles = Boolean(opt("keep-files"));
if (!ids.length || !ids[0] || (oneProject && !oneDir)) {
  console.error(
    "usage: publish-html.mjs --only ID[,ID…] [--dry-run] [--keep-files]\n" +
      "       publish-html.mjs --project <post id> --dir <post folder> [--dry-run] [--keep-files]",
  );
  process.exit(2);
}

const readText = (dir, name) =>
  existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim() : undefined;

const store = dry ? null : r2FromEnv();
const FONT = /^font\/|^application\/font/;

// checksum → page file id, per brand (ready 'asset' files on R2)
const known = new Map();
async function loadKnown(brand) {
  if (known.has(brand)) return known.get(brand);
  const m = new Map();
  for (let from = 0; ; from += 1000) {
    const rows = await api(
      `/rest/v1/files?brand_id=eq.${brand}&kind=eq.asset&status=eq.ready&checksum=not.is.null&select=id,checksum,mime_type&order=created_at.asc`,
      { headers: { Range: `${from}-${from + 999}` } },
    );
    for (const r of rows) if (!m.has(r.checksum)) m.set(r.checksum, r);
    if (rows.length < 1000) break;
  }
  known.set(brand, m);
  return m;
}

const stats = { pages: 0, uploadedPages: 0, newAssets: 0, newAssetBytes: 0, removed: 0, thumbs: 0 };

/** Uploads one page file to R2 through the database checks (type, size caps, storage left). */
async function putAsset(project, name, buf, mime, code = null) {
  const f = await rpc("file_request_upload", {
    p_actor: null,
    p_workspace_id: project.workspace_id,
    p_kind: "asset",
    p_file_name: name,
    p_mime_type: mime,
    p_size: buf.length,
    p_brand_id: project.brand_id,
    p_project_id: null,
    p_code: code,
    p_language: null,
    p_checksum: sha256(buf),
  });
  assertR2Key(project.workspace_id, f.r2_key); // company guard (P8-T08)
  await store.put(f.r2_key, buf, mime);
  const size = await store.size(f.r2_key);
  return rpc("file_mark_ready", { p_actor: null, p_file_id: f.id, p_actual_size: size });
}

/** rootPath + bytes → the page file id (reused, or uploaded now); fonts are collected in `fonts`. */
async function resolverFor(project, fonts) {
  const m = await loadKnown(project.brand_id);
  return async (rootPath, buf) => {
    assertOwnFiles(`src="${rootPath}"`, rootPath);
    const sum = sha256(buf);
    const mime = mimeOf(rootPath);
    let row = m.get(sum);
    if (!row) {
      const name = basename(rootPath).replace(/[^A-Za-z0-9._-]/g, "_");
      stats.newAssets++;
      stats.newAssetBytes += buf.length;
      if (dry) {
        row = { id: `00000000-0000-4000-8000-${sum.slice(0, 12)}`, mime_type: mime };
      } else {
        try {
          row = await putAsset(project, name, buf, mime);
        } catch (e) {
          throw new Error(`${rootPath.replace(/^\/+/, "")}: ${e.message}`);
        }
        if (wantsThumb(name, buf.length)) {
          try {
            const thumb = await makeThumb(buf, name);
            await putAsset(project, `${name}.thumb.webp`, thumb, "image/webp", `thumb:${row.id}`);
            stats.thumbs++;
          } catch (e) {
            console.error(`    small copy of ${name} skipped: ${e.message}`); // the CRM shows the original
          }
        }
      }
      m.set(sum, row);
    }
    if (FONT.test(row.mime_type ?? mime)) fonts.add(row.id);
    return row.id;
  };
}

/**
 * A motion reel (reel.html, studio engine) cannot run inside the CRM sandbox (the engine loads its
 * files at run time), so it is reviewed as a small preview video per language: half size, lower
 * quality. The full video is rendered locally after approval (render-approved.mjs), from the same
 * reel.html (its checksum is kept in the row).
 */
async function reelItems(id, project, reel, existing) {
  const source = sha256(readFileSync(reel));
  const tmp = mkdtempSync(join(tmpdir(), `reel-${id}-`));
  const items = [];
  for (const language of ["en", "ar"]) {
    const cur = existing.find((e) => e.kind === "video" && e.language === language);
    if (cur?.metadata?.preview && cur.metadata.source_sha256 === source && cur.storage_path) {
      const { id: _i, live_url: _l, ...keep } = cur;
      items.push(keep);
      continue;
    }
    const out = join(tmp, `${id}_${language.toUpperCase()}_preview.mp4`);
    if (dry) {
      console.log(`    would render the ${language} preview of ${relative(CONTENT, reel)}`);
      continue;
    }
    const r = spawnSync(
      process.execPath,
      [
        "studio/render.mjs",
        relative(CONTENT, reel),
        "--lang",
        language,
        "--scale",
        "0.5",
        "--crf",
        "30",
        "--out",
        out,
      ],
      { cwd: CONTENT, stdio: ["ignore", "ignore", "inherit"] },
    );
    if (r.status || !existsSync(out))
      throw new Error(`the ${language} preview of reel.html did not render`);
    const buf = readFileSync(out);
    const sum = sha256(buf);
    const file = `${id}_${language.toUpperCase()}_preview.mp4`;
    const path = `${project.id}/imported/${language}/${sum.slice(0, 8)}-${file}`;
    await upload("media", path, buf, "video/mp4");
    await putThumb("media", path, buf);
    stats.uploadedPages++;
    items.push({
      language,
      kind: "video",
      slide_index: null,
      file_name: file,
      storage_path: path,
      mime_type: "video/mp4",
      file_size: buf.length,
      width: null,
      height: null,
      duration: videoSeconds(out),
      checksum: sum,
      metadata: {
        preview: true,
        scale: 0.5,
        source: relative(CONTENT, reel).split("\\").join("/"),
        source_sha256: source,
      },
    });
  }
  rmSync(tmp, { recursive: true, force: true });
  return items;
}

function videoSeconds(file) {
  try {
    const ff = createRequire(join(CONTENT, "studio", "package.json"))("ffmpeg-static");
    const r = spawnSync(ff, ["-hide_banner", "-i", file], { encoding: "utf8" });
    const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr ?? "");
    return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
  } catch {
    return null;
  }
}

const projects = oneProject
  ? (
      await api(
        `/rest/v1/content_projects?id=eq.${encodeURIComponent(oneProject)}&select=id,title,status,workspace_id,brand_id,source_metadata`,
      )
    ).map((p) => ({ ...p, source_metadata: { ...p.source_metadata, plan_id: ids[0] } }))
  : await api(
      "/rest/v1/content_projects?source_metadata->>origin=eq.content_plan_import&select=id,title,status,workspace_id,brand_id,source_metadata",
    );
let companyDir = null;
let companySlug = null;
if (oneProject) {
  if (!projects.length) throw new Error(`no post ${oneProject}`);
  const [w] = await api(`/rest/v1/workspaces?id=eq.${projects[0].workspace_id}&select=slug`);
  companySlug = w.slug;
  companyDir = assertInsideCompany(w.slug, oneDir); // the folder must be inside the post's company (D11)
}
/** A company post may not use another company's files (D11): its R2 keys or its local folder. */
function assertOwnFiles(text, where) {
  if (!companySlug) return;
  const bad = foreignReferences(text, {
    companyId: projects[0].workspace_id,
    slug: companySlug,
  }).filter((b) => b.reason.startsWith("another company"));
  if (bad.length)
    throw new Error(`${where} uses another company's files: ${bad.map((b) => b.ref).join(", ")}`);
}
const brands = new Set();
let failed = 0;

for (const id of ids) {
  const matches = projects.filter((p) => p.source_metadata?.plan_id === id);
  if (matches.length !== 1) {
    console.log(
      `${id}: ${matches.length ? "more than one project has this plan ID" : "no imported project"} — skipped`,
    );
    failed++;
    continue;
  }
  const project = matches[0];
  if (!project.brand_id) {
    console.log(`${id}: the project has no brand — skipped`);
    failed++;
    continue;
  }
  if (!["new", "ready_to_publish"].includes(project.status)) {
    console.log(`${id}: the project is ${project.status} — skipped`);
    failed++;
    continue;
  }
  const dir = companyDir ?? postFolder(id);
  const pages = dir ? postPages(id, dir) : [];
  const reel =
    dir && !pages.length && existsSync(join(dir, "reel.html")) ? join(dir, "reel.html") : null;
  if (!pages.length && !reel) {
    console.log(
      `${id}: no source/*.html pages or reel.html${dir ? ` in ${relative(CONTENT, dir)}` : " (no post folder)"} — skipped`,
    );
    failed++;
    continue;
  }
  brands.add(project.brand_id);
  try {
    const fonts = new Set();
    const resolve = await resolverFor(project, fonts);
    const existing = await api(
      `/rest/v1/imported_media?project_id=eq.${project.id}&select=id,language,kind,slide_index,file_name,checksum,storage_path,has_html,mime_type,file_size,width,height,duration,metadata,live_url`,
    );
    const same = new Map(
      existing.filter((e) => e.kind === "html").map((e) => [`${e.language}|${e.slide_index}`, e]),
    );
    const items = reel ? await reelItems(id, project, reel, existing) : [];
    for (const p of pages) {
      assertOwnFiles(readFileSync(p.file, "utf8"), relative(CONTENT, p.file));
      const { html, assets, size } = await bundlePage(p.file, resolve, fileToken);
      assertOwnFiles(html, relative(CONTENT, p.file));
      const sum = sha256(Buffer.from(html, "utf8"));
      const cur = same.get(`${p.language}|${p.slide}`);
      if (cur?.checksum !== sum || !cur?.has_html) stats.uploadedPages++;
      stats.pages++;
      const file = `slide-${String(p.slide).padStart(2, "0")}.html`;
      items.push({
        language: p.language,
        kind: "html",
        slide_index: p.slide,
        file_name: file,
        storage_path: null,
        html,
        mime_type: PAGE_MIME,
        file_size: Buffer.byteLength(html, "utf8"),
        width: size.width,
        height: size.height,
        duration: null,
        checksum: sum,
        metadata: {
          files: assets,
          fonts: assets.filter((id) => fonts.has(id)),
          source: relative(CONTENT, p.file).split("\\").join("/"),
        },
      });
    }
    const langs = [...new Set(items.map((i) => i.language))].join("+");
    const slot = (i) => `${i.language}|${i.kind}|${i.slide_index ?? 0}`;
    const before = new Map(existing.map((e) => [slot(e), e]));
    const changed = items.filter(
      (i) =>
        before.get(slot(i))?.checksum !== i.checksum || (i.html && !before.get(slot(i))?.has_html),
    ).length;
    const slots = new Set(items.map(slot));
    // Rows in a slot this run fills are replaced in place; the rest go (old PNG/MP4 versions too,
    // unless --keep-files or the version is already live).
    const stale = existing.filter(
      (e) => !slots.has(slot(e)) && (e.kind === "html" || (!keepFiles && !e.live_url)),
    );
    console.log(
      `${id} → ${project.title} [${project.status}] ${langs}: ${items.length} ${reel ? "reel previews" : "pages"} ` +
        `(${changed} changed), ${stale.length} old files to remove`,
    );
    if (dry) continue;

    const finished = { format: "html", source: id };
    const captions = {};
    for (const l of ["en", "ar"]) {
      const t = readText(dir, `caption_${l}.txt`);
      if (t) captions[l] = t;
    }
    const general = readText(dir, "caption.txt");
    if (general) captions.default = general;
    if (Object.keys(captions).length) finished.captions = captions;
    const hashtags = readText(dir, "hashtags.txt");
    if (hashtags) finished.hashtags = hashtags;
    const r = await rpc("save_imported_media", {
      p_project_id: project.id,
      p_items: items,
      p_finished: finished,
    });
    console.log(`    saved: ${r.new} new, ${r.replaced} replaced, ${r.unchanged} unchanged`);
    for (const e of stale) {
      await api(`/rest/v1/imported_media?id=eq.${e.id}`, { method: "DELETE" });
      stats.removed++;
    }
  } catch (e) {
    console.error(`${id}: ${e.message}`);
    failed++;
  }
}

if (!dry) {
  for (const brand of brands) {
    // Storage copies of pages published before P8-T05
    const unused = await rpc("unused_html_assets", { p_brand_id: brand });
    for (const u of unused) await api(`/rest/v1/html_assets?id=eq.${u.id}`, { method: "DELETE" });
    if (unused.length)
      console.log(`old shared Storage files no page uses: ${unused.length} removed`);
    // R2 page files: remove the object first; if R2 refuses, the record stays and is listed next time
    const gone = await rpc("unused_page_files", { p_brand_id: brand });
    for (const g of gone) {
      const [row] = await api(`/rest/v1/files?id=eq.${g.id}&select=workspace_id`);
      assertR2Key(row.workspace_id, g.r2_key);
      await store.remove(g.r2_key);
      await rpc("file_mark_removed", { p_file_id: g.id, p_status: "deleted" });
    }
    if (gone.length) console.log(`page files no page uses: ${gone.length} removed from R2`);
  }
  const purged = await purgeQueue();
  if (purged) console.log(`storage: ${purged} files removed`);
}
console.log(
  `${dry ? "[dry run] " : ""}${stats.pages} pages (${stats.uploadedPages} uploaded), ` +
    `${stats.newAssets} new page files on R2 (${(stats.newAssetBytes / 1e6).toFixed(1)} MB, ${stats.thumbs} small copies), ` +
    `${stats.removed} old files removed` +
    (failed ? `; ${failed} posts skipped or failed` : ""),
);
process.exit(failed ? 1 : 0);
