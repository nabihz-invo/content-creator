#!/usr/bin/env node
/**
 * Thumbnails for files already in storage (P5-T28). See lib.mjs.
 *
 *   node --env-file=workers/.env scripts/thumbs/thumbs.mjs            # dry run: what is missing
 *   node --env-file=workers/.env scripts/thumbs/thumbs.mjs --apply    # make the missing ones
 *       [--bucket media|brand-assets|previews] [--limit N] [--no-local]
 *
 * Downloading counts as egress, so the original is read from the content kit when a local file has
 * the same checksum as the stored one (brand_assets, html_assets and imported_media record it);
 * only the rest is downloaded. The dry run prints both totals. --apply also removes thumbnails
 * whose original is gone.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { api, CONTENT, download, send, sha256, URL_, H } from "../html/lib.mjs";
import { isThumb, makeThumb, thumbPath, wantsThumb, THUMB_SUFFIX } from "./lib.mjs";

const args = process.argv.slice(2);
const opt = (k) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? undefined : (args[i + 1] ?? true);
};
const apply = args.includes("--apply");
const buckets = opt("bucket") ? [opt("bucket")] : ["media", "brand-assets", "previews"];
const limit = Number(opt("limit") ?? Infinity);
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/** Every object in a bucket: [{ path, size }]. */
async function listAll(bucket, prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await api(`/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        prefix,
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" },
      }),
    });
    for (const o of page) {
      const path = prefix ? `${prefix}/${o.name}` : o.name;
      if (o.id === null) out.push(...(await listAll(bucket, path)));
      else out.push({ path, size: Number(o.metadata?.size ?? 0) });
    }
    if (page.length < 1000) return out;
  }
}

// Stored path → sha256 of its bytes, from the tables that record it.
const checksums = new Map();
for (const table of ["brand_assets", "html_assets", "imported_media"]) {
  for (let from = 0; ; from += 1000) {
    const rows = await api(
      `/rest/v1/${table}?select=storage_path,checksum&storage_path=not.is.null&order=storage_path`,
      { headers: { Range: `${from}-${from + 999}` } },
    );
    for (const r of rows) checksums.set(r.storage_path, r.checksum);
    if (rows.length < 1000) break;
  }
}

// Local files of the content kit by size; hashed only when a stored file has the same size.
const bySize = new Map();
if (!args.includes("--no-local")) {
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(p);
      } else if (wantsThumb(e.name, Infinity)) {
        const size = statSync(p).size;
        bySize.set(size, [...(bySize.get(size) ?? []), p]);
      }
    }
  };
  walk(CONTENT);
}
const hashes = new Map();
function localCopy(o) {
  const want = checksums.get(o.path);
  if (!want) return null;
  for (const p of bySize.get(o.size) ?? []) {
    if (!hashes.has(p)) hashes.set(p, sha256(readFileSync(p)));
    if (hashes.get(p) === want) return p;
  }
  return null;
}

let made = 0;
let failed = 0;
let downloaded = 0;
for (const bucket of buckets) {
  const objects = await listAll(bucket);
  const have = new Set(objects.map((o) => o.path));
  const missing = objects
    .filter((o) => wantsThumb(o.path, o.size) && !have.has(thumbPath(o.path)))
    .slice(0, limit)
    .map((o) => ({ ...o, local: localCopy(o) }));
  const orphans = objects.filter(
    (o) => isThumb(o.path) && !have.has(o.path.slice(0, -THUMB_SUFFIX.length)),
  );
  const remote = missing.filter((o) => !o.local);
  const bytes = remote.reduce((s, o) => s + o.size, 0);
  console.log(
    `${bucket}: ${objects.length} files, ${missing.length} need a thumbnail (${missing.length - remote.length} from local copies, ${remote.length} to download = ${mb(bytes)}), ${orphans.length} orphan thumbnails`,
  );
  if (!apply) continue;

  for (const [n, o] of missing.entries()) {
    try {
      let buf;
      if (o.local) buf = readFileSync(o.local);
      else {
        buf = await download(bucket, o.path);
        downloaded += buf.length;
      }
      const thumb = await makeThumb(buf, o.path);
      const r = await send(`${URL_}/storage/v1/object/${bucket}/${thumbPath(o.path)}`, {
        method: "POST",
        headers: {
          ...H,
          "content-type": "image/webp",
          "cache-control": "max-age=604800",
          "x-upsert": "true",
        },
        body: thumb,
      });
      if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
      made++;
      if ((n + 1) % 25 === 0 || n + 1 === missing.length)
        console.log(`  ${n + 1}/${missing.length}`);
    } catch (e) {
      failed++;
      console.error(`  ${o.path}: ${e.message}`);
    }
  }
  if (orphans.length) {
    const r = await send(`${URL_}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: { ...H, "content-type": "application/json" },
      body: JSON.stringify({ prefixes: orphans.map((o) => o.path) }),
    });
    console.log(`  orphans removed: ${r.ok ? orphans.length : `failed ${r.status}`}`);
  }
}
if (apply)
  console.log(`done: ${made} thumbnails made, ${failed} failed, ${mb(downloaded)} downloaded`);
else console.log("dry run: add --apply to make them");
