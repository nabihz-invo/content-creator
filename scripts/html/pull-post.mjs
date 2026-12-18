#!/usr/bin/env node
/**
 * A company post's pages from the CRM → editable source files on this computer (the reverse of
 * publish-html --project). Use it before changing a post that was built on another computer: the
 * post folders under content/clients/ are not in git, but every page is stored in the CRM (P8-T05).
 *
 *   node --env-file=workers/.env scripts/html/pull-post.mjs --project <post id> [--dir <post folder>] [--force]
 *
 * --dir defaults to the folder the pages were published from (noted in each page), so publishing the
 * pulled pages unchanged is a no-op; a different folder makes the next publish re-save every page.
 * Writes <dir>/source/<ID>[-AR][-NN].html (ID = the folder name up to the first "_", as publish-html
 * reads it), the post's own stylesheets/scripts next to them, its pictures in source/img/, and
 * caption_en.txt / caption_ar.txt / caption.txt / hashtags.txt from the CRM when they are not there.
 * Brand files (fonts, logos, brand.css) point back to the kit under content/brands/ when the same file
 * is there (matched by checksum); anything else is downloaded from the company's R2 folder.
 *
 * Check: each written page is bundled again exactly as publish-html does and compared with the stored
 * page; the script says "identical" or exits 1. Publishing it unchanged would then change nothing
 * except the source path noted in the page.
 *
 * Safety: the folder must be inside the post's company (D11); only that company's files are used; an
 * existing source/ folder is never overwritten without --force. Reels (reel.html) are not supported.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve as resolvePath } from "node:path";
import { assertInsideCompany, assertR2Key } from "../lib/company-scope.mjs";
import { r2FromEnv } from "../r2/s3.mjs";
import { CONTENT, FILE_TOKEN, api, bundlePage, fileToken, sha256 } from "./lib.mjs";

const argv = process.argv.slice(2);
const opt = (k) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? undefined : argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true;
};
const projectId = opt("project");
const dirArg = opt("dir");
const force = Boolean(opt("force"));
if (typeof projectId !== "string" || (dirArg !== undefined && typeof dirArg !== "string")) {
  console.error("usage: pull-post.mjs --project <post id> [--dir <post folder>] [--force]");
  process.exit(2);
}

const [project] = await api(
  `/rest/v1/content_projects?id=eq.${encodeURIComponent(projectId)}&select=id,title,workspace_id,source_metadata`,
);
if (!project) throw new Error(`no post ${projectId}`);
const [company] = await api(`/rest/v1/workspaces?id=eq.${project.workspace_id}&select=slug`);
const rows = await api(
  `/rest/v1/imported_media?project_id=eq.${project.id}&kind=eq.html&has_html=is.true` +
    `&select=language,slide_index,html,metadata&order=language,slide_index`,
);
if (!rows.length) throw new Error(`${project.title}: no stored pages to pull`);

// The folder the pages were published from (each page notes its source file). Pulling into that same
// folder makes an unchanged republish a no-op; another folder name changes the source path inside
// every page, so publishing from there re-saves them all and the review starts over.
const origins = [
  ...new Set(rows.map((r) => r.metadata?.source?.split("/").slice(0, -2).join("/"))),
];
const origin = origins.length === 1 && origins[0] ? join(CONTENT, origins[0]) : null;
if (!dirArg && !origin)
  throw new Error("the pages don't say which folder they came from; pass --dir");
// D11: only this company's folder
const dir = assertInsideCompany(company.slug, dirArg ? resolvePath(dirArg) : origin);
if (origin && resolvePath(origin) !== dir)
  console.warn(
    `note: the pages were published from ${relative(CONTENT, origin)}; publishing from this folder ` +
      "re-saves every page and the review starts over",
  );
const id = basename(dir).split("_")[0];
const src = join(dir, "source");
if (rows.some((r) => r.metadata?.reel)) throw new Error("reels are not supported by pull-post yet");
if (existsSync(src) && readdirSync(src).some((f) => f.endsWith(".html")) && !force)
  throw new Error(`${relative(CONTENT, src)} already has pages; pass --force to replace them`);
mkdirSync(join(src, "img"), { recursive: true });

// The brand kits on this computer, by checksum → their root path (/brands/...).
const kit = new Map();
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const root = "/" + relative(CONTENT, p).split("\\").join("/");
      const sum = sha256(readFileSync(p));
      if (!kit.has(sum)) kit.set(sum, root);
    }
  }
})(join(CONTENT, "brands"));

// Every file the pages use: kit path when the same file is in the kit, else downloaded to source/img/.
const ids = [...new Set(rows.flatMap((r) => [...r.html.matchAll(FILE_TOKEN)].map((m) => m[1])))];
const files = ids.length
  ? await api(
      `/rest/v1/files?id=in.(${ids.join(",")})&select=id,workspace_id,file_name,r2_key,checksum`,
    )
  : [];
if (files.length !== ids.length) throw new Error("some page files are missing in the CRM");
const store = r2FromEnv();
const target = new Map(); // file id → reference used in the source (root path or img/<name>)
const idBySum = new Map(); // checksum → file id, for the check
const used = new Set();
let downloaded = 0;
for (const f of files) {
  if (f.workspace_id !== project.workspace_id)
    throw new Error(`file ${f.id} belongs to another company`);
  idBySum.set(f.checksum, f.id);
  if (kit.has(f.checksum)) {
    target.set(f.id, kit.get(f.checksum));
    continue;
  }
  assertR2Key(project.workspace_id, f.r2_key);
  const buf = await store.get(f.r2_key);
  if (sha256(buf) !== f.checksum)
    throw new Error(`${f.file_name}: download does not match its checksum`);
  let name = basename(f.file_name).replace(/[^\w.-]+/g, "-");
  if (used.has(name)) name = `${f.id.slice(0, 8)}-${name}`;
  used.add(name);
  writeFileSync(join(src, "img", name), buf);
  target.set(f.id, `img/${name}`);
  downloaded++;
}
// Kit files are root paths (/brands/…); downloaded ones are relative to source/ (img/…), which
// works both in the pages and in the stylesheets written next to them.
const untoken = (s) => s.replace(FILE_TOKEN, (m, fid) => target.get(fid));

// Inlined blocks: "<style>/* path */\n…\n</style>" and "<script…>/* path */\n…\n</script>".
const BLOCK = /<(style|script)([^>]*)>\/\* ([^*]+?) \*\/\n([\s\S]*?)\n<\/\1>/g;
const written = new Map(); // source file name → its text (both languages must agree)
function sourcePage(html, useKit) {
  let h = html.replace(
    /<meta http-equiv="Content-Security-Policy"[^>]*><style>html,body\{margin:0\}<\/style>/,
    "",
  );
  h = h.replace(BLOCK, (all, tag, attrs, path, body) => {
    const own = path.startsWith("clients/");
    if (!own && useKit && existsSync(join(CONTENT, path))) {
      return tag === "style"
        ? `<link rel="stylesheet" href="/${path}">`
        : `<script${attrs} src="/${path}"></script>`;
    }
    const name = basename(path);
    const text = untoken(tag === "script" ? body.replace(/<\\\/script/gi, "</script") : body);
    if (written.has(name) && written.get(name) !== text)
      throw new Error(`${name} differs between pages; pull them one at a time`);
    written.set(name, text);
    return tag === "style"
      ? `<link rel="stylesheet" href="${name}">`
      : `<script${attrs} src="${name}"></script>`;
  });
  h = untoken(h);
  if (/@@(file|asset):/.test(h)) throw new Error("a file reference could not be resolved");
  return h;
}

// Bundle a page as publish-html does; equal to the stored page when the round trip is exact.
const header = /<(style|script)([^>]*)>\/\* [^*]+? \*\/\n/g; // source paths differ by folder name only
const norm = (s) => s.replace(header, "<$1$2>/* */\n");
async function sameAsStored(file, stored) {
  const { html } = await bundlePage(
    file,
    async (ref, buf) => {
      const fid = idBySum.get(sha256(buf));
      if (!fid) throw new Error(`${ref} is not one of the post's files`);
      return fid;
    },
    fileToken,
  );
  return norm(html) === norm(stored);
}

const perLang = (l) => rows.filter((r) => r.language === l).length;
let bad = 0;
for (const r of rows) {
  const nn = perLang(r.language) > 1 ? `-${String(r.slide_index).padStart(2, "0")}` : "";
  const name = `${id}${r.language === "ar" ? "-AR" : ""}${nn}.html`;
  const file = join(src, name);
  let ok = false;
  for (const useKit of [true, false]) {
    // First try the kit's shared files; if this computer's kit differs, keep the stored copies.
    writeFileSync(file, sourcePage(r.html, useKit));
    for (const [n, text] of written) writeFileSync(join(src, n), text);
    if ((ok = await sameAsStored(file, r.html))) {
      console.log(
        `${name}: identical to the CRM page${useKit ? "" : " (with its own copy of the shared files)"}`,
      );
      break;
    }
  }
  if (!ok) {
    console.error(`${name}: NOT identical to the CRM page; check it before publishing`);
    bad++;
  }
}

const fin = project.source_metadata?.finished ?? {};
const texts = {
  "caption_en.txt": fin.captions?.en,
  "caption_ar.txt": fin.captions?.ar,
  "caption.txt": fin.captions?.default,
  "hashtags.txt": fin.hashtags,
};
for (const [n, t] of Object.entries(texts)) {
  if (typeof t === "string" && t.trim() && (force || !existsSync(join(dir, n))))
    writeFileSync(join(dir, n), t);
}
console.log(
  `${project.title}: ${rows.length} page(s) in ${relative(CONTENT, src)}, ${downloaded} file(s) downloaded, ` +
    `${files.length - downloaded} from the brand kit`,
);
process.exit(bad ? 1 : 0);
