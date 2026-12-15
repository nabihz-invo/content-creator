#!/usr/bin/env node
/**
 * P8-T29: no Supabase Storage call outside the known legacy files (D1). Company code (P8) uses R2 only.
 * The files below are the internal (Stacko) screens and scripts that still read Storage; they move to
 * R2 with P8-T06 / P8-T01, which the owner put on hold (2026-11-28). Remove a line when its file is
 * moved. Any other file with a Storage call fails this check.
 *
 *   node scripts/checks/no-storage.mjs
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "../../..");
const DIRS = ["apps/crm/src", "scripts", "workers", "packages", "supabase/functions"];
const EXT = /\.(ts|tsx|mjs|js|py)$/;
const CALL = /supabase\.storage\b|\/storage\/v1\/object|\.storage\s*\.from\(/;

/** Legacy Storage users, waiting for P8-T06 / P8-T01 (on hold). */
export const LEGACY = new Set([
  "apps/crm/src/features/brands/BrandDetailPage.tsx",
  "apps/crm/src/features/projects/HtmlPage.tsx",
  "apps/crm/src/features/projects/media/MediaPanel.tsx",
  "apps/crm/src/features/library/VisualLibraryPage.tsx",
  "apps/crm/src/features/media/MediaLibraryPage.tsx",
  "apps/crm/src/lib/queries.ts",
  "apps/crm/src/lib/thumbs.ts",
  "scripts/thumbs/thumbs.mjs",
  "scripts/library/library.mjs",
  "scripts/thumbs/lib.mjs",
  "scripts/brand/sync-kit.mjs",
  "scripts/html/lib.mjs", // pages published before P8-T05 and their Storage clean-up
  "scripts/import/finished-posts.mjs",
  "supabase/functions/_shared/storage.ts", // the storage_deletions queue (rule 2)
]);

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else if (EXT.test(name) && !/\.test\.|_test\./.test(name)) out.push(abs);
  }
  return out;
}

const found = [];
for (const d of DIRS) {
  for (const f of walk(join(ROOT, d), [])) {
    const rel = relative(ROOT, f).split(sep).join("/");
    if (rel === "scripts/checks/no-storage.mjs") continue;
    const lines = readFileSync(f, "utf8").split("\n");
    lines.forEach((l, i) => {
      if (CALL.test(l) && !LEGACY.has(rel))
        found.push(`${rel}:${i + 1}: ${l.trim().slice(0, 120)}`);
    });
  }
}
if (found.length) {
  console.error(
    "Supabase Storage calls outside the legacy list (use R2, scripts/r2 or lib/files.ts):",
  );
  for (const x of found) console.error(`  ${x}`);
  process.exit(1);
}
console.log(`no new Storage calls (${LEGACY.size} legacy files wait for P8-T06)`);
