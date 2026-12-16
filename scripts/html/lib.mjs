/**
 * HTML posts (P5-T25): shared helpers for publish-html.mjs and render-approved.mjs.
 *
 * A post page (content/posts/<month>/<ID>_<slug>/source/<page>.html) uses root paths into the content
 * kit (/assets/…, /studio/…). bundlePage() turns it into one self-contained HTML file:
 *   - <link rel="stylesheet" href="/…"> and <script src="/…"> are inlined (CSS url()s made absolute);
 *   - every other /assets/… or /studio/… reference (images, fonts, backgrounds, audio) becomes a token
 *     pointing at one shared copy of that file: @@file:<file id>@@ for a page file on R2 (P8-T05), or
 *     @@asset:<brand-assets path>@@ in pages published before that (Storage, P5-T25).
 * The CRM and the local renderer swap the tokens for links or the file's bytes (resolveTokens,
 * resolveFileTokens).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const CONTENT = join(REPO, "content");
export const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error(
    "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (node --env-file=workers/.env …)",
  );
  process.exit(2);
}
export const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };

export const TOKEN = /@@asset:([^@\s"'()<>]+)@@/g;
export const FILE_TOKEN = /@@file:([0-9a-f-]{36})@@/g;
export const fileToken = (id) => `@@file:${id}@@`;
export const assetToken = (path) => `@@asset:${path}@@`;
export const PAGE_MIME = "text/html";

export const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".jfif": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".json": "application/json",
  ".txt": "text/plain",
  ".css": "text/css",
  ".js": "text/javascript",
};

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

// Retries network errors and 429/5xx with backoff (uploads use x-upsert, so a retry is safe).
export async function send(url, init, tries = 6) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, init);
      if ((r.status === 429 || r.status >= 500) && n < tries) {
        await r.text();
        throw new Error(`HTTP ${r.status}`);
      }
      return r;
    } catch (e) {
      if (n >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, Math.min(20000, 1500 * 2 ** (n - 1))));
    }
  }
}

export async function api(path, init = {}) {
  const r = await send(`${URL_}${path}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  const text = await r.text();
  if (!r.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

export const rpc = (fn, args) =>
  api(`/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(args),
  });

export async function upload(bucket, path, buf, contentType) {
  const r = await send(`${URL_}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { ...H, "content-type": contentType, "x-upsert": "true" },
    body: buf,
  });
  if (!r.ok) throw new Error(`upload ${bucket}/${path}: ${r.status} ${await r.text()}`);
}

export async function download(bucket, path) {
  const r = await send(`${URL_}/storage/v1/object/${bucket}/${path}`, { headers: H });
  if (!r.ok) throw new Error(`download ${bucket}/${path}: ${r.status} ${await r.text()}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Signed URLs for many paths of one bucket: { path: url }. */
export async function signMany(bucket, paths, expiresIn = 3600) {
  const out = {};
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const res = await api(`/storage/v1/object/sign/${bucket}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expiresIn, paths: batch }),
    });
    for (const r of res) {
      if (!r.signedURL) throw new Error(`cannot sign ${bucket}/${r.path}: ${r.error ?? "missing"}`);
      out[r.path] = `${URL_}/storage/v1${r.signedURL}`;
    }
  }
  return out;
}

/** Swaps @@asset:…@@ tokens for URLs. Throws if a token has no URL. */
export function resolveTokens(html, urls) {
  return html.replace(TOKEN, (_, p) => {
    const u = urls[p];
    if (!u) throw new Error(`no URL for asset ${p}`);
    return u;
  });
}

export const tokenPaths = (html) => [...new Set([...html.matchAll(TOKEN)].map((m) => m[1]))];

/** The R2 page files a page points at (P8-T05). */
export const fileTokenIds = (html) => [...new Set([...html.matchAll(FILE_TOKEN)].map((m) => m[1]))];

/** Swaps @@file:<id>@@ tokens for URLs or data URLs. Throws if a token has none. */
export function resolveFileTokens(html, urls) {
  return html.replace(FILE_TOKEN, (_, id) => {
    const u = urls[id];
    if (!u) throw new Error(`no file for ${id}`);
    return u;
  });
}

/** Removes the files queued by deleted / replaced rows (same job as the API's purgeStorage). */
export async function purgeQueue() {
  let removed = 0;
  for (;;) {
    const rows = await rpc("claim_storage_deletions", { p_limit: 500 });
    if (!rows?.length) break;
    const done = [];
    const failed = {};
    for (const bucket of new Set(rows.map((r) => r.bucket))) {
      const items = rows.filter((r) => r.bucket === bucket);
      const r = await send(`${URL_}/storage/v1/object/${bucket}`, {
        method: "DELETE",
        headers: { ...H, "content-type": "application/json" },
        body: JSON.stringify({ prefixes: items.map((i) => i.path) }),
      });
      if (r.ok) done.push(...items.map((i) => i.id));
      else for (const i of items) failed[i.id] = `${r.status} ${await r.text()}`;
    }
    await rpc("finish_storage_deletions", { p_done: done, p_failed: failed });
    removed += done.length;
    if (Object.keys(failed).length) {
      console.error(
        `  storage: ${Object.keys(failed).length} files could not be removed (retried later)`,
      );
      break;
    }
  }
  return removed;
}

// ---------------------------------------------------------------------------
// Post folders and pages
// ---------------------------------------------------------------------------
export function postFolder(id, root = join(CONTENT, "posts")) {
  for (const month of readdirSync(root)) {
    const m = join(root, month);
    if (!statSync(m).isDirectory()) continue;
    for (const name of readdirSync(m))
      if (name.startsWith(`${id}_`) && statSync(join(m, name)).isDirectory()) return join(m, name);
  }
  return null;
}

/**
 * The pages of a post: source/<ID>[-AR][-NN].html (also <ID>-NN-AR.html). One page per language is
 * slide 1; carousels are numbered. Returns [{ file, language, slide }] sorted.
 */
export function postPages(id, dir) {
  const src = join(dir, "source");
  if (!existsSync(src)) return [];
  const pages = [];
  for (const f of readdirSync(src).filter((f) => f.endsWith(".html"))) {
    const name = basename(f, ".html");
    if (!name.startsWith(id)) continue;
    const rest = name.slice(id.length);
    if (rest && !rest.startsWith("-")) continue;
    const parts = rest.split("-").filter(Boolean);
    const language = parts.some((p) => p.toUpperCase() === "AR") ? "ar" : "en";
    const nums = parts.filter((p) => /^\d+$/.test(p));
    const others = parts.filter((p) => p.toUpperCase() !== "AR" && !/^\d+$/.test(p));
    if (others.length || nums.length > 1) continue; // e.g. drafts, variants
    pages.push({ file: join(src, f), language, slide: nums.length ? Number(nums[0]) : 1 });
  }
  pages.sort((a, b) => a.language.localeCompare(b.language) || a.slide - b.slide);
  const seen = new Set();
  for (const p of pages) {
    const k = `${p.language}|${p.slide}`;
    if (seen.has(k)) throw new Error(`${id}: two pages for ${p.language} slide ${p.slide}`);
    seen.add(k);
  }
  return pages;
}

// ---------------------------------------------------------------------------
// Bundling
// ---------------------------------------------------------------------------
const ROOT_REF = /(?<=["'(\s=,])\/(?:assets|studio|posts|brands|clients)\/[A-Za-z0-9._~%\-/@+]+/g;

/** Relative src/poster/url() references (e.g. src="../img/map-en.png") made root paths, so they are bundled too. */
function absoluteRefs(html, file) {
  const base = "/" + relative(CONTENT, dirname(file)).split(sep).join("/");
  const fix = (u) => (/^(data:|https?:|blob:|#|\/|@@asset:)/.test(u) ? u : posix.normalize(posix.join(base, u)));
  return html
    .replace(/(\b(?:src|poster)=)(["'])([^"']+)\2/gi, (m, a, q, u) => a + q + fix(u) + q)
    // A post's own stylesheet is linked by a relative path (href="post.css"): resolve it too, or
    // it is never inlined and the page loses its layout in the CRM's sandbox (P8-T36 fix).
    .replace(/(<link\b[^>]*\bhref=)(["'])([^"']+)\2/gi, (m, a, q, u) => a + q + fix(u) + q)
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => `url(${q}${fix(u)}${q})`);
}

const local = (rootPath) => join(CONTENT, decodeURIComponent(rootPath).replace(/^\/+/, ""));

function readRoot(rootPath, missing) {
  const f = local(rootPath);
  if (!existsSync(f) || !statSync(f).isFile()) {
    missing.add(rootPath);
    return null;
  }
  return readFileSync(f);
}

/** CSS with every url() made a root path (relative ones resolve against the stylesheet). */
function absoluteCss(css, cssRootPath) {
  const base = posix.dirname(cssRootPath);
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => {
    if (/^(data:|https?:|#|@@asset:)/.test(u) || u.startsWith("/")) return m;
    return `url(${q}${posix.normalize(posix.join(base, u))}${q})`;
  });
}

/** Page size from the template's `html,body{width:…px;height:…px}` (default 1080×1350). */
export function pageSize(html) {
  const m = /html\s*,\s*body\s*\{\s*width:\s*(\d+)px;\s*height:\s*(\d+)px/.exec(html);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : { width: 1080, height: 1350 };
}

const CSP =
  "default-src 'none'; img-src https: data: blob:; font-src https: data:; media-src https: data: blob:; " +
  "style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'";

/**
 * Inlines the page's stylesheets and scripts and replaces every remaining kit reference by a token.
 * resolveAsset(rootPath, buf) returns what the file is stored as: an R2 file id (token = fileToken,
 * the default since P8-T05) or a brand-assets storage path (token = assetToken).
 * Returns { html, assets: [ids or paths], size }.
 */
export async function bundlePage(file, resolveAsset, token = fileToken) {
  const missing = new Set();
  let html = absoluteRefs(readFileSync(file, "utf8"), file);
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
    const href = /href=["'](\/[^"']+)["']/i.exec(tag)?.[1];
    if (!href) return tag;
    const buf = readRoot(href, missing);
    return buf
      ? `<style>/* ${href.slice(1)} */\n${absoluteCss(buf.toString("utf8"), href)}\n</style>`
      : tag;
  });
  html = html.replace(
    /<script\b([^>]*)\bsrc=["'](\/[^"']+)["']([^>]*)><\/script>/gi,
    (tag, a, src, b) => {
      const buf = readRoot(src, missing);
      return buf
        ? `<script${a}${b}>/* ${src.slice(1)} */\n${buf.toString("utf8").replace(/<\/script/gi, "<\\/script")}\n</script>`
        : tag;
    },
  );
  const refs = [...new Set(html.match(ROOT_REF) ?? [])];
  const map = {};
  for (const ref of refs) {
    const buf = readRoot(ref, missing);
    if (buf) map[ref] = await resolveAsset(ref, buf);
  }
  if (missing.size) throw new Error(`missing files: ${[...missing].join(", ")}`);
  html = html.replace(ROOT_REF, (ref) => token(map[ref]));
  html = html.replace(
    /<head>/i,
    // The margin reset comes first, so the page's own CSS can still set one; without it the
    // browser's 8 px body margin shifts the post inside its exactly-sized frame and cuts its edges.
    `<head><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>html,body{margin:0}</style>`,
  );
  return { html, assets: [...new Set(Object.values(map))], size: pageSize(html) };
}

export const mimeOf = (p) => MIME[extname(p).toLowerCase()] ?? "application/octet-stream";

/** Chromium from the content kit's studio install (playwright is not a root dependency). */
export async function chromium() {
  const { createRequire } = await import("node:module");
  const req = createRequire(join(CONTENT, "studio", "package.json"));
  return req("playwright").chromium;
}

// ---------------------------------------------------------------------------
// Reels (P8-T34): reviewed as their HTML page, played by the engine's own player
// ---------------------------------------------------------------------------
const REEL_ORIGIN = "http://reel.local";

/**
 * Runs in the sandboxed frame before the engine: the reel asks for kit paths ("/assets/…") that are
 * built at run time, so they can't be swapped in the text. This maps each path to its token (→ R2
 * link in the CRM) where the page sets it: img / video / audio src, new Audio(), setAttribute,
 * <style> text (fonts) and inline background images. It also picks the language and keeps the
 * engine's player to play / pause, a restart button and the time line.
 */
function reelPrelude(map, language) {
  const json = JSON.stringify(map).replace(/</g, "\\u003c");
  return `<script>/* P8-T34 reel prelude */(function(){"use strict";
var M=${json};window.SM_LANG=${JSON.stringify(language)};
function m(u){if(typeof u!=="string")return u;var k=u.replace(/^https?:\\/\\/[^/]+/,"").split("#")[0].split("?")[0];try{k=decodeURI(k)}catch(e){}return M[k]||u}
function css(t){return typeof t==="string"?t.replace(/url\\(\\s*(['"]?)([^'")]+)\\1\\s*\\)/g,function(x,q,u){var r=m(u);return r===u?x:"url("+q+r+q+")"}):t}
function prop(o,n,f){var d=Object.getOwnPropertyDescriptor(o,n);if(!d||!d.set)return;Object.defineProperty(o,n,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){d.set.call(this,f(v))}})}
prop(HTMLImageElement.prototype,"src",m);prop(HTMLMediaElement.prototype,"src",m);prop(HTMLSourceElement.prototype,"src",m);prop(HTMLVideoElement.prototype,"poster",m);
var tc=Object.getOwnPropertyDescriptor(Node.prototype,"textContent");Object.defineProperty(HTMLStyleElement.prototype,"textContent",{configurable:true,get:tc.get,set:function(v){tc.set.call(this,css(v))}});
["backgroundImage","background"].forEach(function(n){prop(CSSStyleDeclaration.prototype,n,css)});
var sp=CSSStyleDeclaration.prototype.setProperty;CSSStyleDeclaration.prototype.setProperty=function(n,v,p){return sp.call(this,n,css(v),p)};
var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){var l=String(n).toLowerCase();if(l==="src"||l==="poster")v=m(String(v));else if(l==="style")v=css(String(v));return sa.call(this,n,v)};
var A=window.Audio;function Au(s){return s===undefined?new A():new A(m(s))}Au.prototype=A.prototype;window.Audio=Au;
function fix(el){if(!el||el.nodeType!==1)return;if(el.tagName==="STYLE"){var t=tc.get.call(el),c=css(t);if(c!==t)tc.set.call(el,c);return}
["src","poster"].forEach(function(a){var v=el.getAttribute(a);if(v){var r=m(v);if(r!==v)sa.call(el,a,r)}});var st=el.getAttribute("style");if(st&&st.indexOf("url(")>=0){var c2=css(st);if(c2!==st)sa.call(el,"style",c2)}
if(el.classList&&el.classList.contains("sm-player"))player(el);for(var i=0;i<el.children.length;i++)fix(el.children[i])}
function player(bar){if(bar.querySelector("[data-x=restart]"))return;var b=document.createElement("button");b.dataset.x="restart";b.title="Restart";b.setAttribute("aria-label","Restart");b.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:auto"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>';
b.onclick=function(){var r=bar.querySelector("input[type=range]");r.value=0;r.dispatchEvent(new Event("input"))};var p=bar.querySelector("[data-a=play]");if(p)p.after(b)}
new MutationObserver(function(l){l.forEach(function(r){if(r.type==="attributes")fix(r.target);else if(r.type==="characterData")fix(r.target.parentNode);else r.addedNodes.forEach(function(n){fix(n.nodeType===1?n:n.parentNode)})})}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["src","poster","style"]});
document.addEventListener("DOMContentLoaded",function(){var s=document.createElement("style");tc.set.call(s,".sm-player [data-a=back],.sm-player [data-a=fwd],.sm-player [data-a=safe],.sm-player [data-a=loop]{display:none}.sm-player{gap:8px;padding:0 8px}.sm-player .tm{min-width:0;font-size:11px;white-space:nowrap}@media (max-width:320px){.sm-player .tm{display:none}}");document.head.appendChild(s)});
})();</script>`;
}

/**
 * A reel page for one language (P8-T34): opens reel.html in a headless browser on a stand-in origin
 * that serves the kit from content/, steps through the whole timeline and records every file the
 * reel loads; adds the sound effects, voice and music the player plays. Scripts are inlined; every
 * other file goes through resolveAsset (→ R2 page file) and is reached through the prelude's map.
 * Returns { html, assets, size, duration }.
 */
export async function bundleReel(file, language, resolveAsset, token = fileToken) {
  const rel = "/" + relative(CONTENT, file).split(sep).join("/");
  const missing = new Set();
  const used = new Set();
  const browser = await (await chromium()).launch();
  let meta;
  try {
    const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
    await page.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== REEL_ORIGIN) return route.abort();
      const p = decodeURIComponent(u.pathname);
      const f = local(p);
      if (!existsSync(f) || !statSync(f).isFile()) {
        missing.add(p);
        return route.fulfill({ status: 404, body: "" });
      }
      if (p !== rel) used.add(p);
      const ct = /\.html?$/i.test(p) ? "text/html; charset=utf-8" : /\.m?js$/i.test(p) ? "text/javascript" : mimeOf(p);
      return route.fulfill({ status: 200, body: readFileSync(f), contentType: ct });
    });
    await page.goto(`${REEL_ORIGIN}${rel}?render=1&lang=${language}`, { waitUntil: "load" });
    meta = await page.evaluate(async () => {
      await window.SM_READY;
      const m = window.SM_META();
      for (let t = 0; t < m.duration; t += 0.25) await window.SM_SEEK(t);
      await window.SM_SEEK(m.duration);
      // every declared font face (the CRM's player bar and other weights may use ones the render did not)
      const fonts = [];
      for (const ss of document.styleSheets)
        for (const r of ss.cssRules)
          if (r instanceof CSSFontFaceRule)
            for (const x of r.style.getPropertyValue("src").matchAll(/url\(\s*["']?([^"')]+)/g)) fonts.push(x[1]);
      return { w: m.w, h: m.h, duration: m.duration, sfx: m.sfx, audio: m.audio, fonts };
    });
    await page.waitForLoadState("networkidle");
  } finally {
    await browser.close();
  }
  for (const c of meta.sfx ?? []) used.add(`/assets/audio/sfx/${c.name}.mp3`);
  for (const f of meta.fonts ?? []) used.add(decodeURIComponent(new URL(f, REEL_ORIGIN + rel).pathname));
  for (const k of ["voice", "music"])
    if (typeof meta.audio?.[k] === "string") used.add(decodeURIComponent(new URL(meta.audio[k], REEL_ORIGIN + rel).pathname));

  let html = absoluteRefs(readFileSync(file, "utf8"), file);
  const inlined = new Set();
  html = html.replace(/<script\b([^>]*)\bsrc=["'](\/[^"']+)["']([^>]*)><\/script>/gi, (tag, a, src, b) => {
    const buf = readRoot(src, missing);
    if (!buf) return tag;
    inlined.add(src);
    return `<script${a}${b}>/* ${src.slice(1)} */\n${buf.toString("utf8").replace(/<\/script/gi, "<\\/script")}\n</script>`;
  });
  const map = {};
  const ids = [];
  for (const p of [...used].sort()) {
    if (inlined.has(p)) continue;
    const buf = readRoot(p, missing);
    if (!buf) continue;
    const id = await resolveAsset(p, buf);
    ids.push(id);
    map[p] = token(id);
  }
  if (missing.size) throw new Error(`missing files: ${[...missing].join(", ")}`);
  html = html.replace(
    /<head>/i,
    `<head><meta http-equiv="Content-Security-Policy" content="${CSP}">${reelPrelude(map, language)}`,
  );
  return {
    html,
    assets: [...new Set(ids)],
    size: { width: meta.w ?? 1080, height: meta.h ?? 1920 },
    duration: meta.duration ?? null,
  };
}

/** A post's folder from a page's metadata.source ("clients/<co>/<brand>/posts/…/<ID>_x/source/a.html"). */
export function postDirFromSource(source) {
  let dir = dirname(join(CONTENT, String(source)));
  if (basename(dir) === "source") dir = dirname(dir);
  return dir;
}
