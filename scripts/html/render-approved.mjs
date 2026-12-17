#!/usr/bin/env node
/**
 * Approved HTML posts → PNGs on this computer (P5-T25). Nothing is uploaded.
 *
 *   node --env-file=workers/.env scripts/html/render-approved.mjs [--only IDEA-054,IDEA-060] [--out DIR] [--force] [--scale 2]
 *   node --env-file=workers/.env scripts/html/render-approved.mjs --project <post id> [--force]   (a company's post, P8-T26)
 *
 * Renders the pages exactly as they were approved in the CRM: each page is read from the database
 * (P8-T05; older pages are downloaded from Storage), its @@file:<id>@@ tokens are swapped for the
 * file's bytes read from R2 (data URLs; @@asset:…@@ tokens of older pages for signed Storage URLs)
 * and it is screenshot in Chromium at its own size.
 * Output: <post folder>/final/en/slide-01.png …, ar/… plus approved.json (page checksums), or
 * <DIR>/<ID>/en/… with --out. Without --only, every approved HTML post that has no approved.json yet
 * (or an older one) is rendered; --force renders again.
 * --project: one approved post of any company (scripts/agent/deliver.mjs); the output goes to its own
 * folder (from the pages' source path), which must be inside that company's folder (D11).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { assertInsideCompany, assertR2Key } from "../lib/company-scope.mjs";
import { r2FromEnv } from "../r2/s3.mjs";
import {
  CONTENT,
  api,
  chromium,
  download,
  fileTokenIds,
  postDirFromSource,
  postFolder,
  resolveFileTokens,
  resolveTokens,
  sha256,
  signMany,
  tokenPaths,
} from "./lib.mjs";

// R2 page files as data URLs, read once per run (a file id never changes its bytes)
let store = null;
const dataUrls = new Map();
async function fileDataUrls(ids) {
  const missing = ids.filter((id) => !dataUrls.has(id));
  for (let i = 0; i < missing.length; i += 100) {
    const batch = missing.slice(i, i + 100);
    const rows = await api(
      `/rest/v1/files?id=in.(${batch.join(",")})&status=eq.ready&select=id,workspace_id,r2_key,mime_type`,
    );
    store ??= r2FromEnv();
    for (const r of rows) {
      assertR2Key(r.workspace_id, r.r2_key); // company guard (P8-T08)
      const buf = await store.get(r.r2_key);
      dataUrls.set(r.id, `data:${r.mime_type};base64,${buf.toString("base64")}`);
    }
  }
  return Object.fromEntries(
    ids.filter((id) => dataUrls.has(id)).map((id) => [id, dataUrls.get(id)]),
  );
}

/** A company post's final/ folder: beside its pages, inside the company's folder (D11). */
async function companyFinal(project, row) {
  const [w] = await api(`/rest/v1/workspaces?id=eq.${project.workspace_id}&select=slug,kind`);
  const dir = postDirFromSource(row.metadata?.source ?? "");
  if (w.kind === "customer") assertInsideCompany(w.slug, dir);
  return join(dir, "final");
}

const argv = process.argv.slice(2);
const opt = (k) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? undefined : argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true;
};
const only =
  typeof opt("only") === "string"
    ? new Set(
        opt("only")
          .split(",")
          .map((s) => s.trim()),
      )
    : null;
const outRoot = typeof opt("out") === "string" ? opt("out") : null;
const force = Boolean(opt("force"));
const scale = Number(opt("scale") ?? 2); // 2× by default: text at 1× looked pixelated (owner, 2026-12-16)

const oneProject = typeof opt("project") === "string" ? opt("project") : null;
const projects = oneProject
  ? await api(
      `/rest/v1/content_projects?id=eq.${encodeURIComponent(oneProject)}&select=id,title,status,workspace_id,source_metadata&source_metadata->review->>status=eq.approved`,
    )
  : await api(
      "/rest/v1/content_projects?source_metadata->>origin=eq.content_plan_import&select=id,title,status,workspace_id,source_metadata&source_metadata->review->>status=eq.approved",
    );
if (oneProject && !projects.length) {
  console.error(`${oneProject}: not an approved post`);
  process.exit(1);
}
const todo = [];
for (const p of projects) {
  const id = p.source_metadata?.plan_id ?? (oneProject ? `P-${p.id.slice(0, 8)}` : null);
  if (!id || (only && !only.has(id))) continue;
  const rows = await api(
    `/rest/v1/imported_media?project_id=eq.${p.id}&kind=in.(html,video)&or=(storage_path.not.is.null,has_html.is.true)&select=language,kind,slide_index,storage_path,html,checksum,width,height,metadata&order=language,slide_index`,
  );
  // P8-T34: a reel is reviewed as its HTML page (metadata.reel); older reels as a preview video
  const pages = rows.filter((r) => r.kind === "html" && !r.metadata?.reel);
  const reels = rows.filter(
    (r) => (r.kind === "video" && r.metadata?.preview) || (r.kind === "html" && r.metadata?.reel),
  );
  if (pages.length || reels.length) todo.push({ id, project: p, pages, reels });
}
if (only)
  for (const id of only)
    if (!todo.some((t) => t.id === id)) console.log(`${id}: not an approved HTML post — skipped`);
if (!todo.length) {
  console.log("nothing to render");
  process.exit(0);
}

const browser = todo.some((t) => t.pages.length) ? await (await chromium()).launch() : null;
const context = browser ? await browser.newContext({ deviceScaleFactor: scale }) : null;
let rendered = 0;
try {
  for (const { id, project, pages, reels } of todo) {
    const base = outRoot
      ? join(outRoot, id)
      : oneProject
        ? await companyFinal(project, pages[0] ?? reels[0])
        : (() => {
          const d = postFolder(id);
          return d ? join(d, "final") : join(process.cwd(), "approved", id);
        })();
    const manifestPath = join(base, "approved.json");
    const manifest = {
      id,
      project_id: project.id,
      approved_at: project.source_metadata.review.at,
      pages: pages.map((p) => ({
        language: p.language,
        slide: p.slide_index,
        checksum: p.checksum,
      })),
      reels: reels.map((r) => ({ language: r.language, source_sha256: r.metadata.source_sha256 })),
    };
    if (!force && existsSync(manifestPath)) {
      const old = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (
        JSON.stringify(old.pages) === JSON.stringify(manifest.pages) &&
        JSON.stringify(old.reels ?? []) === JSON.stringify(manifest.reels)
      ) {
        console.log(`${id}: already rendered (${base})`);
        continue;
      }
    }
    const htmls = await Promise.all(
      pages.map(async (p) => p.html ?? (await download("media", p.storage_path)).toString("utf8")),
    );
    const oldPaths = [...new Set(htmls.flatMap(tokenPaths))];
    const urls = oldPaths.length ? await signMany("brand-assets", oldPaths, 1800) : {};
    const files = await fileDataUrls([...new Set(htmls.flatMap(fileTokenIds))]);
    for (const [k, p] of pages.entries()) {
      const page = await context.newPage();
      await page.setViewportSize({ width: p.width ?? 1080, height: p.height ?? 1350 });
      const failedReq = [];
      page.on("requestfailed", (r) => failedReq.push(r.url().split("?")[0]));
      page.on(
        "response",
        (r) => r.status() >= 400 && failedReq.push(`${r.status()} ${r.url().split("?")[0]}`),
      );
      await page.setContent(resolveFileTokens(resolveTokens(htmls[k], urls), files), {
        waitUntil: "networkidle",
      });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      if (failedReq.length)
        throw new Error(
          `${id} ${p.language} slide ${p.slide_index}: files did not load: ${failedReq.join(", ")}`,
        );
      const dir = join(base, p.language);
      mkdirSync(dir, { recursive: true });
      const target = join(dir, `slide-${String(p.slide_index).padStart(2, "0")}.png`);
      const post = await page.$(".post");
      await (post ? post.screenshot({ path: target }) : page.screenshot({ path: target }));
      await page.close();
      rendered++;
    }
    // Reels: the approved page (or older preview) was made from reel.html with this checksum; render the full video
    // from the same file, or stop if it changed since.
    for (const r of reels) {
      const reel = join(CONTENT, r.metadata.source);
      if (!existsSync(reel) || sha256(readFileSync(reel)) !== r.metadata.source_sha256)
        throw new Error(
          `${id}: ${r.metadata.source} changed since it was approved — publish it again`,
        );
      const dir = join(base, r.language);
      mkdirSync(dir, { recursive: true });
      const out = join(dir, `${id}_${r.language.toUpperCase()}.mp4`);
      const res = spawnSync(
        process.execPath,
        ["studio/render.mjs", r.metadata.source, "--lang", r.language, "--out", out],
        { cwd: CONTENT, stdio: ["ignore", "inherit", "inherit"] },
      );
      if (res.status || !existsSync(out))
        throw new Error(`${id}: the ${r.language} video did not render`);
      rendered++;
    }
    mkdirSync(base, { recursive: true });
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    console.log(
      `${id}: ${pages.length} PNGs${reels.length ? ` + ${reels.length} videos` : ""} → ${base}`,
    );
  }
} finally {
  await browser?.close();
}
console.log(`${rendered} files rendered`);
