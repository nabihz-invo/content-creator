#!/usr/bin/env node
/**
 * Saves a social media analysis (P8-T31) for a claimed `analyse_social` request.
 *
 *   node --env-file=workers/.env scripts/agent/save-report.mjs <request-id> --html <report.html> \
 *     --title "December 2026 social media report" [--summary "one or two sentences"] [--dry-run]
 *
 * The page is bundled like a post page (scripts/html/lib.mjs → bundlePage): stylesheets and scripts
 * inlined, every picture, font or chart image a file of the brand on R2 referenced by @@file:<id>@@.
 * A picture with the same bytes as a file already there (a page file, or one of the company's own
 * uploaded screenshots) is reused, so nothing is stored twice. The page is saved as text in
 * social_reports through social_report_save (version 1, 2, … per brand and month); then finish the
 * request with `queue.mjs done <id> --result-json '{"report_id": "…"}'`.
 * The page must sit inside the request's company folder and may not use another company's files (D11).
 */
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { assertInsideCompany, assertR2Key, foreignReferences } from "../lib/company-scope.mjs";
import { r2FromEnv } from "../r2/s3.mjs";
import { api, bundlePage, fileTokenIds, mimeOf, rpc, sha256 } from "../html/lib.mjs";

const argv = process.argv.slice(2);
const opt = (k) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? undefined : argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true;
};
const id = argv[0];
const htmlFile = typeof opt("html") === "string" ? resolve(opt("html")) : null;
const title = typeof opt("title") === "string" ? opt("title").trim() : "";
const summary = typeof opt("summary") === "string" ? opt("summary").trim() : null;
const dry = Boolean(opt("dry-run"));
if (!/^[0-9a-f-]{36}$/.test(id ?? "") || !htmlFile || !title) {
  console.error(
    'usage: save-report.mjs <request-id> --html <report.html> --title "…" [--summary "…"] [--dry-run]',
  );
  process.exit(2);
}

const [r] = await api(`/rest/v1/agent_requests?id=eq.${id}&select=id,workspace_id,brand_id,kind,status`);
if (!r || r.kind !== "analyse_social") throw new Error("not an analyse_social request");
if (r.status !== "working") throw new Error(`the request is ${r.status}; claim it first (queue.mjs claim)`);
const [company] = await api(`/rest/v1/workspaces?id=eq.${r.workspace_id}&select=id,slug`);
assertInsideCompany(company.slug, htmlFile); // the page comes from this company's folder

function assertOwnFiles(text, where) {
  const bad = foreignReferences(text, { companyId: r.workspace_id, slug: company.slug }).filter((b) =>
    b.reason.startsWith("another company"),
  );
  if (bad.length) throw new Error(`${where} uses another company's files: ${bad.map((b) => b.ref).join(", ")}`);
}

// checksum → this brand's ready files (page files and the company's uploaded screenshots)
const known = new Map();
for (let from = 0; ; from += 1000) {
  const rows = await api(
    `/rest/v1/files?brand_id=eq.${r.brand_id}&workspace_id=eq.${r.workspace_id}&kind=in.(asset,report)&status=eq.ready&checksum=not.is.null&select=id,checksum,mime_type,kind&order=created_at.asc`,
    { headers: { Range: `${from}-${from + 999}` } },
  );
  for (const f of rows) if (!known.has(f.checksum) || f.kind === "asset") known.set(f.checksum, f);
  if (rows.length < 1000) break;
}

const store = dry ? null : r2FromEnv();
const fonts = new Set();
let uploaded = 0;
let reused = 0;
async function resolveAsset(rootPath, buf) {
  assertOwnFiles(`src="${rootPath}"`, rootPath);
  const sum = sha256(buf);
  const mime = mimeOf(rootPath);
  let row = known.get(sum);
  if (row) reused++;
  else if (dry) {
    row = { id: `00000000-0000-4000-8000-${sum.slice(0, 12)}`, mime_type: mime };
    uploaded++;
  } else {
    const f = await rpc("file_request_upload", {
      p_actor: null,
      p_workspace_id: r.workspace_id,
      p_kind: "asset",
      p_file_name: basename(rootPath).replace(/[^A-Za-z0-9._-]/g, "_"),
      p_mime_type: mime,
      p_size: buf.length,
      p_brand_id: r.brand_id,
      p_project_id: null,
      p_code: null,
      p_language: null,
      p_checksum: sum,
    });
    assertR2Key(r.workspace_id, f.r2_key);
    await store.put(f.r2_key, buf, mime);
    row = await rpc("file_mark_ready", {
      p_actor: null,
      p_file_id: f.id,
      p_actual_size: await store.size(f.r2_key),
    });
    known.set(sum, row);
    uploaded++;
  }
  if (/^font\//.test(row.mime_type ?? mime)) fonts.add(row.id);
  return row.id;
}

assertOwnFiles(readFileSync(htmlFile, "utf8"), basename(htmlFile));
const page = await bundlePage(htmlFile, resolveAsset);
assertOwnFiles(page.html, `${basename(htmlFile)} (bundled)`);
const kb = Math.round(Buffer.byteLength(page.html) / 1024);
console.error(
  `${basename(htmlFile)}: ${kb} KB of text, ${fileTokenIds(page.html).length} files (${uploaded} new, ${reused} reused)`,
);
if (Buffer.byteLength(page.html) > 2_000_000) throw new Error("the page is over 2 MB; use pictures, not inlined data");
if (dry) {
  console.log(JSON.stringify({ dry_run: true, request: r.id, kb }, null, 2));
  process.exit(0);
}
const reportId = await rpc("social_report_save", {
  p_request_id: r.id,
  p_title: title,
  p_html: page.html,
  p_summary: summary,
  p_fonts: [...fonts],
});
console.log(JSON.stringify({ request: r.id, report_id: reportId }, null, 2));
