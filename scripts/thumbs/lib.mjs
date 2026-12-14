/**
 * Thumbnails (P5-T28): every stored image or video bigger than THUMB_MIN_BYTES gets a small WebP
 * next to it, `<path>.thumb.webp` in the same bucket (same folder, so the same storage policies).
 * The CRM grids load the thumbnail and fall back to the original when there is none; the original
 * is only downloaded in the viewer. Deleting a file queues its thumbnail too (migration
 * 20261128100000), so nothing is left behind.
 *
 * Made with ffmpeg (see ffmpegBin): fit in 512×512, WebP quality 72, about
 * 20–40 KB instead of 1–5 MB. Videos use the frame at 0.5 s.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { CONTENT, send, URL_, H } from "../html/lib.mjs";

/**
 * The ffmpeg to use: FFMPEG_PATH when it exists on this computer (workers/.env is shared between
 * PCs, so it may name another machine's path), else the content studio's ffmpeg-static (it has the
 * WebP encoder; Homebrew's ffmpeg may not), else `ffmpeg` on PATH.
 */
function ffmpegBin() {
  const env = process.env.FFMPEG_PATH;
  if (env && existsSync(env)) return env;
  try {
    const bundled = createRequire(join(CONTENT, "studio", "package.json"))("ffmpeg-static");
    if (bundled && existsSync(bundled)) return bundled;
  } catch {
    // studio not installed on this computer
  }
  return "ffmpeg";
}

export const THUMB_SUFFIX = ".thumb.webp";
export const THUMB_MIN_BYTES = 100 * 1024;
const IMAGE = new Set([".png", ".jpg", ".jpeg", ".jfif", ".webp", ".gif"]);
const VIDEO = new Set([".mp4", ".webm", ".mov"]);

export const thumbPath = (path) => `${path}${THUMB_SUFFIX}`;
export const isThumb = (path) => path.endsWith(THUMB_SUFFIX);

/** Whether a stored file should have a thumbnail. */
export function wantsThumb(path, size) {
  if (isThumb(path) || size < THUMB_MIN_BYTES) return false;
  const ext = extname(path).toLowerCase();
  return IMAGE.has(ext) || VIDEO.has(ext);
}

function run(bin, args) {
  return new Promise((ok, fail) => {
    const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", fail);
    p.on("close", (code) =>
      code === 0 ? ok() : fail(new Error(`ffmpeg exit ${code}: ${err.slice(-300)}`)),
    );
  });
}

/** WebP thumbnail of an image or video file's bytes. `name` gives the extension. */
export async function makeThumb(buf, name) {
  const ext = extname(name).toLowerCase();
  const dir = mkdtempSync(join(tmpdir(), "thumb-"));
  try {
    const src = join(dir, `src${ext}`);
    const out = join(dir, "out.webp");
    writeFileSync(src, buf);
    await run(ffmpegBin(), [
      "-v",
      "error",
      "-y",
      ...(VIDEO.has(ext) ? ["-ss", "0.5"] : []),
      "-i",
      src,
      "-frames:v",
      "1",
      "-vf",
      "scale='min(512,iw)':'min(512,ih)':force_original_aspect_ratio=decrease",
      "-c:v",
      "libwebp",
      "-quality",
      "72",
      out,
    ]);
    return readFileSync(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Makes and uploads the thumbnail of a file that was just uploaded (its bytes are still in
 * memory, so nothing is downloaded). Never throws: a missing thumbnail only means the CRM shows
 * the original, and `thumbs.mjs` can make it later.
 */
export async function putThumb(bucket, path, buf) {
  if (!wantsThumb(path, buf.length)) return false;
  try {
    const thumb = await makeThumb(buf, path);
    const r = await send(`${URL_}/storage/v1/object/${bucket}/${thumbPath(path)}`, {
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
    return true;
  } catch (e) {
    console.error(`  thumbnail ${bucket}/${path} skipped: ${e.message}`);
    return false;
  }
}
