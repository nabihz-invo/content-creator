#!/usr/bin/env node
/**
 * Nightly backup of the company folders (P8-T27). Each company's folder under content/clients/<slug>/
 * (sources, plans, brand kit, finals) is packed into .tar.gz parts that fit the 60 MB backup cap and
 * uploaded to R2 as `backup` files of that company (kind backup: never shown in the CRM, not counted in
 * the company's plan storage, only the service role writes them). The agent tick runs it every 30
 * minutes; it only backs up between 01:00 and 06:00 on this computer (or when the last backup is
 * older than 36 hours), at most once in 20 hours, and only when the folder changed.
 *
 *   node --env-file=workers/.env scripts/backup/backup.mjs run [--company <slug>] [--force] [--dry-run]
 *   node --env-file=workers/.env scripts/backup/backup.mjs list <slug>
 *   node --env-file=workers/.env scripts/backup/backup.mjs restore <slug> --out <empty dir> [--set <stamp-hash>]
 *   node --env-file=workers/.env scripts/backup/backup.mjs verify <slug> <restored dir>
 *
 * restore downloads a set (the newest complete one by default), checks each part's sha256, refuses
 * entries outside the folder, and unpacks it into a new folder (never over the live one). verify
 * compares a restored folder with the live one file by file.
 * Company isolation (D11): files are read only inside the company's folder (no symlinks) and every
 * R2 key is checked against the company's prefix.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertInsideCompany,
  assertR2Key,
  assertSlug,
  companyRoot,
  CONTENT_DIR,
} from "../lib/company-scope.mjs";
import { r2FromEnv } from "../r2/s3.mjs";

export const FILE_CAP = 60 * 1024 * 1024; // file_request_upload's cap for a backup
export const PART_CAP = 55 * 1024 * 1024; // raw bytes per part, leaving room for the tar headers
export const KEEP_SETS = 3;
const SKIP = new Set([".DS_Store", "Thumbs.db", "desktop.ini", "node_modules", ".cache"]);
const NAME = /^backup-(\d{8}-\d{6})-([0-9a-f]{8})-(\d+)of(\d+)\.tar\.gz$/;

/** Every file of the folder (relative, '/' separated), without symlinks or junk. */
export function listFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      if (SKIP.has(name)) continue;
      const abs = join(dir, name);
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(abs);
      else if (st.isFile())
        out.push({
          path: relative(root, abs).split(sep).join("/"),
          size: st.size,
          mtime: Math.floor(st.mtimeMs),
        });
    }
  };
  if (existsSync(root)) walk(root);
  return out;
}

/** Changes when a file is added, removed, resized or touched. */
export function manifestHash(files) {
  const h = createHash("sha256");
  for (const f of [...files].sort((a, b) => (a.path < b.path ? -1 : 1)))
    h.update(`${f.path}\0${f.size}\0${f.mtime}\n`);
  return h.digest("hex");
}

/** Groups files into parts of at most `cap` bytes, in path order; files bigger than a part are left out. */
export function planParts(files, cap = PART_CAP) {
  const parts = [];
  const tooBig = [];
  let cur = [];
  let size = 0;
  for (const f of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    if (f.size > cap) {
      tooBig.push(f);
      continue;
    }
    if (cur.length && size + f.size > cap) {
      parts.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(f);
    size += f.size;
  }
  if (cur.length) parts.push(cur);
  return { parts, tooBig };
}

/** A tar listing is safe when no entry is absolute or climbs out with "..". */
export function unsafeEntries(names) {
  return names.filter(
    (n) =>
      n.startsWith("/") ||
      n.startsWith("\\") ||
      /^[a-zA-Z]:/.test(n) ||
      n.split(/[\\/]/).includes(".."),
  );
}

export function parseName(name) {
  const m = NAME.exec(name);
  return m
    ? { stamp: m[1], hash: m[2], set: `${m[1]}-${m[2]}`, n: Number(m[3]), of: Number(m[4]) }
    : null;
}

/** Backup sets from file rows, newest first; `complete` when every part is ready. */
export function groupSets(rows) {
  const sets = new Map();
  for (const r of rows) {
    const p = parseName(r.file_name);
    if (!p) continue;
    const s = sets.get(p.set) ?? {
      set: p.set,
      stamp: p.stamp,
      hash: p.hash,
      of: p.of,
      files: [],
      created_at: r.created_at,
    };
    s.files.push({ ...r, n: p.n });
    if (Date.parse(r.created_at) > Date.parse(s.created_at)) s.created_at = r.created_at;
    sets.set(p.set, s);
  }
  return [...sets.values()]
    .map((s) => ({
      ...s,
      files: s.files.sort((a, b) => a.n - b.n),
      complete: s.files.length === s.of && s.files.every((f) => f.status === "ready"),
    }))
    .sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.set < b.set ? 1 : -1),
    );
}

/** Whether the scheduled run should back up now. */
export function isDue(lastAt, now = new Date()) {
  if (!lastAt) return true;
  const hours = (now - new Date(lastAt)) / 3600000;
  if (hours >= 36) return true;
  return hours >= 20 && now.getHours() >= 1 && now.getHours() < 6;
}

function tar(args, env = {}) {
  const r = spawnSync("tar", args, {
    encoding: "utf8",
    env: { ...process.env, COPYFILE_DISABLE: "1", ...env },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) throw new Error(`tar: ${r.error.message}`);
  if (r.status !== 0)
    throw new Error(`tar ${args[0]} failed: ${(r.stderr || "").trim().slice(0, 400)}`);
  return r.stdout;
}

// ---------------------------------------------------------------------------------------------
// Database / R2
// ---------------------------------------------------------------------------------------------
const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
async function rest(path, { method = "GET", body } = {}) {
  if (!URL_ || !KEY)
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (use --env-file=workers/.env)",
    );
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: KEY,
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.message ?? `${res.status}`);
  return data;
}
const rpc = (fn, args = {}) => rest(`rpc/${fn}`, { method: "POST", body: args });
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const mb = (n) => `${(Number(n) / 1048576).toFixed(1)} MB`;
let store = null;
const r2 = () => (store ??= r2FromEnv());

async function companyBySlug(slug) {
  assertSlug(slug);
  const [w] = await rest(`workspaces?select=id,name,slug&slug=eq.${encodeURIComponent(slug)}`);
  return w ?? null;
}

async function backupRows(companyId) {
  return rest(
    `files?select=id,workspace_id,file_name,size_bytes,checksum,r2_key,status,created_at&workspace_id=eq.${companyId}&kind=eq.backup&status=in.(pending,ready)&order=created_at.desc&limit=500`,
  );
}

async function removeFile(f) {
  assertR2Key(f.workspace_id, f.r2_key);
  await r2().remove(f.r2_key);
  await rpc("file_mark_removed", { p_file_id: f.id, p_status: "deleted" });
}

/** Backs up one company folder. Returns a one-line summary. */
export async function backupCompany(
  slug,
  { force = false, scheduled = false, dryRun = false, log = console.log } = {},
) {
  const w = await companyBySlug(slug);
  if (!w) return `${slug}: no company with this slug (skipped)`;
  const root = companyRoot(slug, CONTENT_DIR);
  assertInsideCompany(slug, root);
  const files = listFiles(root);
  if (!files.length) return `${slug}: empty folder (skipped)`;
  const hash = manifestHash(files).slice(0, 8);
  const sets = groupSets(await backupRows(w.id));
  const last = sets.find((s) => s.complete);
  if (scheduled && !isDue(last?.created_at)) return `${slug}: not due (last ${last.set})`;
  if (!force && last?.hash === hash) return `${slug}: unchanged since ${last.set}`;

  const { parts, tooBig } = planParts(files);
  for (const f of tooBig)
    log(`backup ${slug}: ${f.path} is ${mb(f.size)}, above a part's size; not in the backup`);
  const total = files.reduce((n, f) => n + f.size, 0);
  if (dryRun)
    return `${slug}: would back up ${files.length} file(s), ${mb(total)} in ${parts.length} part(s)`;

  const now = new Date();
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  const work = mkdtempSync(join(tmpdir(), "cc-backup-"));
  const made = [];
  try {
    for (let i = 0; i < parts.length; i++) {
      for (const f of parts[i]) assertInsideCompany(slug, join(root, f.path));
      const name = `backup-${stamp}-${hash}-${i + 1}of${parts.length}.tar.gz`;
      const list = join(work, `part-${i + 1}.txt`);
      const out = join(work, name);
      writeFileSync(list, parts[i].map((f) => f.path).join("\n") + "\n");
      tar(["-czf", out, "-C", root, "-T", list]);
      const buf = readFileSync(out);
      if (buf.length > FILE_CAP)
        throw new Error(`${name} is ${mb(buf.length)}, above the 60 MB cap`);
      const f = await rpc("file_request_upload", {
        p_actor: null,
        p_workspace_id: w.id,
        p_kind: "backup",
        p_file_name: name,
        p_mime_type: "application/gzip",
        p_size: buf.length,
        p_brand_id: null,
        p_project_id: null,
        p_code: null,
        p_language: null,
        p_checksum: sha256(buf),
      });
      assertR2Key(w.id, f.r2_key); // company guard (P8-T08)
      await r2().put(f.r2_key, buf, "application/gzip");
      made.push(
        await rpc("file_mark_ready", {
          p_actor: null,
          p_file_id: f.id,
          p_actual_size: await r2().size(f.r2_key),
        }),
      );
      rmSync(out, { force: true });
    }
  } catch (e) {
    // A half-made set is removed, so a restore never picks it up.
    for (const f of made) await removeFile(f).catch(() => {});
    throw e;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  // Keep the newest KEEP_SETS complete sets; older sets (complete or left half-made) are removed.
  const current = `${stamp}-${hash}`;
  const after = groupSets(await backupRows(w.id));
  const keep = new Set(
    after
      .filter((s) => s.complete)
      .slice(0, KEEP_SETS)
      .map((s) => s.set),
  );
  let removed = 0;
  for (const s of after.filter(
    (s) =>
      !keep.has(s.set) &&
      s.set !== current &&
      Date.parse(s.created_at) < Date.parse(made[0].created_at),
  )) {
    for (const f of s.files) {
      await removeFile(f);
      removed++;
    }
  }
  const size = made.reduce((n, f) => n + Number(f.size_bytes), 0);
  return `${slug}: backed up ${files.length} file(s) in ${made.length} part(s), ${mb(size)} (set ${stamp}-${hash})${removed ? `; ${removed} old part(s) removed` : ""}${tooBig.length ? `; ${tooBig.length} file(s) too big left out` : ""}`;
}

/** Every company folder under content/clients/. Errors are logged per company; the rest go on. */
export async function runBackups({
  company = null,
  force = false,
  scheduled = false,
  dryRun = false,
  log = console.log,
} = {}) {
  const clients = join(CONTENT_DIR, "clients");
  if (!existsSync(clients)) return [];
  const slugs = company
    ? [company]
    : readdirSync(clients).filter(
        (d) => !d.startsWith(".") && lstatSync(join(clients, d)).isDirectory(),
      );
  const out = [];
  for (const slug of slugs) {
    try {
      const line = await backupCompany(slug, { force, scheduled, dryRun, log });
      out.push(line);
      if (!scheduled || /backed up|would back up/.test(line)) log(`backup ${line}`);
    } catch (e) {
      out.push(`${slug}: failed: ${e.message}`);
      log(`backup ${slug} failed: ${e.message}`);
    }
  }
  return out;
}

/** Downloads a set into an empty folder. Returns the number of files unpacked. */
export async function restore(slug, outDir, { set = null, log = console.log } = {}) {
  const w = await companyBySlug(slug);
  if (!w) throw new Error(`no company with slug "${slug}"`);
  if (existsSync(outDir) && readdirSync(outDir).length)
    throw new Error(`${outDir} is not empty; restore into a new folder`);
  const live = companyRoot(slug, CONTENT_DIR);
  const target = resolve(outDir);
  if (target === live || target.startsWith(live + sep) || live.startsWith(target + sep))
    throw new Error("restore into a new folder, not into or above the live company folder");
  const sets = groupSets(await backupRows(w.id)).filter((s) => s.complete);
  const pick = set ? sets.find((s) => s.set === set || s.stamp === set) : sets[0];
  if (!pick) throw new Error(set ? `no complete backup set "${set}"` : "no complete backup yet");
  mkdirSync(outDir, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "cc-restore-"));
  let count = 0;
  try {
    for (const f of pick.files) {
      const row = await rpc("file_for_download", { p_actor: null, p_file_id: f.id });
      assertR2Key(w.id, row.r2_key);
      const buf = Buffer.from(await r2().get(row.r2_key));
      if (row.checksum && sha256(buf) !== row.checksum)
        throw new Error(`${f.file_name}: checksum does not match`);
      const part = join(work, f.file_name);
      writeFileSync(part, buf);
      const names = tar(["-tzf", part]).split(/\r?\n/).filter(Boolean);
      const bad = unsafeEntries(names);
      if (bad.length)
        throw new Error(`${f.file_name}: unsafe entries (${bad.slice(0, 3).join(", ")})`);
      tar(["-xzf", part, "-C", outDir]);
      count += names.filter((n) => !n.endsWith("/")).length;
      log(`restored ${f.file_name} (${names.length} entries)`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return { set: pick.set, files: count };
}

/** Compares a restored folder with the live one by content. */
export function compareFolders(live, restored) {
  const hashOf = (root, p) => sha256(readFileSync(join(root, p)));
  const a = new Map(listFiles(live).map((f) => [f.path, f]));
  const b = new Map(listFiles(restored).map((f) => [f.path, f]));
  const missing = [...a.keys()].filter((p) => !b.has(p));
  const extra = [...b.keys()].filter((p) => !a.has(p));
  const differ = [...a.keys()].filter(
    (p) => b.has(p) && (a.get(p).size !== b.get(p).size || hashOf(live, p) !== hashOf(restored, p)),
  );
  return { same: [...a.keys()].length - missing.length - differ.length, missing, extra, differ };
}

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const argv = process.argv.slice(2);
  const opt = (k) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : null);
  const cmd = argv[0];
  try {
    if (cmd === "run") {
      const lines = await runBackups({
        company: opt("company"),
        force: argv.includes("--force"),
        dryRun: argv.includes("--dry-run"),
        log: () => {},
      });
      for (const l of lines) console.log(l);
      if (lines.some((l) => l.includes("failed:"))) process.exit(1);
    } else if (cmd === "list") {
      const w = await companyBySlug(argv[1]);
      if (!w) throw new Error(`no company with slug "${argv[1]}"`);
      for (const s of groupSets(await backupRows(w.id)))
        console.log(
          `${s.set}  ${s.files.length}/${s.of} part(s)  ${mb(s.files.reduce((n, f) => n + Number(f.size_bytes), 0))}  ${s.complete ? "complete" : "INCOMPLETE"}  ${s.created_at.slice(0, 16)}`,
        );
    } else if (cmd === "restore") {
      const out = opt("out");
      if (!argv[1] || !out)
        throw new Error("usage: restore <slug> --out <empty dir> [--set <stamp-hash>]");
      const r = await restore(argv[1], out, { set: opt("set") });
      console.log(`restored set ${r.set}: ${r.files} file(s) into ${out}`);
    } else if (cmd === "verify") {
      if (!argv[1] || !argv[2]) throw new Error("usage: verify <slug> <restored dir>");
      const c = compareFolders(companyRoot(argv[1], CONTENT_DIR), argv[2]);
      console.log(
        `${c.same} file(s) the same; ${c.missing.length} missing, ${c.differ.length} different, ${c.extra.length} extra`,
      );
      for (const p of c.missing.slice(0, 20)) console.log(`  missing   ${p}`);
      for (const p of c.differ.slice(0, 20)) console.log(`  different ${p}`);
      for (const p of c.extra.slice(0, 20)) console.log(`  extra     ${p}`);
      if (c.missing.length || c.differ.length) process.exit(1);
    } else {
      console.log("usage: backup.mjs run|list|restore|verify (see the header of this file)");
      process.exit(cmd ? 1 : 0);
    }
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
}
