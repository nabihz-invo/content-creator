import { supabase } from "@/lib/supabase";
import { thumbPath } from "@/lib/queries";

/** Files smaller than this are shown as they are (same rule as scripts/thumbs/lib.mjs). */
const THUMB_MIN_BYTES = 100 * 1024;
const MAX = 512;

/** A WebP copy of an image that fits in 512×512, or null when the file needs none. */
async function makeThumb(file: File): Promise<Blob | null> {
  if (file.size < THUMB_MIN_BYTES || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return null;
  const img = await createImageBitmap(file);
  const scale = Math.min(1, MAX / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return new Promise((ok) => canvas.toBlob((b) => ok(b), "image/webp", 0.72));
}

/**
 * Uploads the thumbnail of a file just stored at `path` (P5-T28). Never fails the upload: without
 * a thumbnail the grids show the original, and `scripts/thumbs/thumbs.mjs` can make it later.
 */
export async function uploadThumb(bucket: "brand-assets" | "media", path: string, file: File) {
  try {
    const thumb = await makeThumb(file);
    if (!thumb) return;
    await supabase.storage
      .from(bucket)
      .upload(thumbPath(path), thumb, { contentType: "image/webp", cacheControl: "604800" });
  } catch {
    // Thumbnails are optional.
  }
}
