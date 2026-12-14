#!/usr/bin/env node
/**
 * A customer brand's asset library (P8-T33): pictures, backgrounds, music, voices on R2.
 *
 *   node --env-file=workers/.env scripts/agent/library.mjs list <brand-id> [--usable]
 *   node --env-file=workers/.env scripts/agent/library.mjs propose <request-id> --file prompts.json
 *       prompts.json: [{ "kind": "image|background|music|voice|other", "shows": "plain words",
 *                        "prompt": "…", "where": "…", "licence": "…", "code": "IMG-03 (to rewrite it)" }]
 *       → entries waiting for the company's OK ("proposed"), linked to the request's post
 *   node --env-file=workers/.env scripts/agent/library.mjs upload <entry-id> <file>
 *       → the made picture or sound to R2, then the entry waits for the company's approval
 *
 * Every entry and file stays in its own company: the file must sit inside that company's folder.
 * Images are made by the owner (D3); the agent writes prompts and uploads what the owner made.
 */
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { assertInsideCompany, assertR2Key, assertSameCompany } from "../lib/company-scope.mjs";
import { api, mimeOf, rpc, sha256 } from "../html/lib.mjs";
import { r2FromEnv } from "../r2/s3.mjs";

const [cmd, arg, ...rest] = process.argv.slice(2);
const opt = (k) => {
  const i = rest.indexOf(`--${k}`);
  return i < 0 ? undefined : (rest[i + 1] ?? true);
};
const KINDS = ["image", "background", "music", "voice", "other"];

async function brandOf(id) {
  const [b] = await api(`/rest/v1/brands?id=eq.${id}&select=id,name,workspace_id`);
  if (!b) throw new Error("no such brand");
  const [w] = await api(`/rest/v1/workspaces?id=eq.${b.workspace_id}&select=id,slug`);
  return { ...b, slug: w.slug };
}

if (cmd === "list" && arg) {
  const usable = rest.includes("--usable");
  const rows = await api(
    `/rest/v1/brand_library?brand_id=eq.${arg}${usable ? "&status=eq.approved" : "&status=neq.retired"}&select=id,code,kind,title,status,where_to_use,prompt,licence,comment,project_id&order=code`,
  );
  for (const r of rows)
    console.log(
      `${r.code.padEnd(7)} ${r.status.padEnd(9)} ${r.kind.padEnd(10)} ${r.title}${r.comment ? `\n          comment: ${r.comment}` : ""}`,
    );
  if (!rows.length) console.log("(empty)");
} else if (cmd === "propose" && arg) {
  const file = typeof opt("file") === "string" ? resolve(opt("file")) : null;
  if (!file) throw new Error("--file prompts.json");
  const [r] = await api(`/rest/v1/agent_requests?id=eq.${arg}&select=id,workspace_id,brand_id,project_id,status,kind`);
  if (!r?.brand_id) throw new Error("no such request, or it has no brand");
  if (r.status !== "working") throw new Error(`the request is ${r.status}; claim it first`);
  const brand = await brandOf(r.brand_id);
  assertInsideCompany(brand.slug, file);
  const list = JSON.parse(readFileSync(file, "utf8"));
  const existing = await api(`/rest/v1/brand_library?brand_id=eq.${r.brand_id}&select=id,code,status`);
  const made = [];
  for (const [i, x] of list.entries()) {
    if (!KINDS.includes(x.kind) || !x.shows?.trim()) throw new Error(`entry ${i + 1}: kind and shows`);
    const old = x.code ? existing.find((e) => e.code === x.code) : null;
    if (x.code && !old) throw new Error(`entry ${i + 1}: ${x.code} is not in the library`);
    const id = await rpc("brand_asset_save", {
      p_brand_id: r.brand_id,
      p_kind: x.kind,
      p_title: x.shows,
      p_prompt: x.prompt ?? null,
      p_where: x.where ?? null,
      p_licence: x.licence ?? null,
      p_project_id: r.project_id,
      p_status: "proposed",
      p_id: old?.id ?? null,
    });
    made.push(id);
  }
  console.log(JSON.stringify({ entries: made }, null, 2));
} else if (cmd === "upload" && arg && rest[0]) {
  const file = resolve(rest[0]);
  const [a] = await api(`/rest/v1/brand_library?id=eq.${arg}&select=id,workspace_id,brand_id,code,kind,status`);
  if (!a) throw new Error("no such entry");
  const brand = await brandOf(a.brand_id);
  assertSameCompany(brand.workspace_id, a, "entry");
  assertInsideCompany(brand.slug, file);
  const buf = readFileSync(file);
  const mime = mimeOf(file);
  const kind = mime.startsWith("audio/") ? "audio" : "image";
  const f = await rpc("file_request_upload", {
    p_actor: null,
    p_workspace_id: a.workspace_id,
    p_kind: kind,
    p_file_name: basename(file),
    p_mime_type: mime,
    p_size: buf.length,
    p_brand_id: a.brand_id,
    p_project_id: null,
    p_code: a.code,
    p_language: null,
    p_checksum: sha256(buf),
  });
  assertR2Key(a.workspace_id, f.r2_key);
  const store = r2FromEnv();
  await store.put(f.r2_key, buf, mime);
  await rpc("file_mark_ready", { p_actor: null, p_file_id: f.id, p_actual_size: await store.size(f.r2_key) });
  await rpc("brand_asset_attach", { p_asset_id: a.id, p_file_id: f.id });
  console.log(`${a.code}: uploaded (${Math.round(buf.length / 1024)} KB); waiting for the company's approval`);
} else {
  console.error(
    "usage: library.mjs list <brand-id> [--usable] | propose <request-id> --file prompts.json | upload <entry-id> <file>",
  );
  process.exit(2);
}
