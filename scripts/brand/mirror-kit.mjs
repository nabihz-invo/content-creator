#!/usr/bin/env node
// P8-T16 (D8): mirrors a company's brand kit from the CRM and R2 to this PC, so the agent reads it
// locally:
//
//   content/clients/<company slug>/brand/company.json            profile (name, contact, about…)
//   content/clients/<company slug>/brand/<brand slug>/kit.json   brand settings (languages, voice, palette…)
//   content/clients/<company slug>/brand/<brand slug>/files/<code or kind>/<file name>
//
// Only changed files are downloaded (sha256). Files removed in the CRM are listed, not deleted, unless
// --prune. The ElevenLabs key is never written to disk: the agent asks for it when it needs it
// (public.company_secret, service role).
//
//   node --env-file=workers/.env scripts/brand/mirror-kit.mjs <company slug or id> [--prune] [--dry-run]
//   node --env-file=workers/.env scripts/brand/mirror-kit.mjs --all [--dry-run]     (every active customer)
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import {
  assertInsideCompany,
  assertR2Key,
  assertSameCompany,
  companyRoot,
} from "../lib/company-scope.mjs";
import { r2FromEnv } from "../r2/s3.mjs";

const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error(
    "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (use --env-file=workers/.env)",
  );
  process.exit(1);
}
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(`--${k}`);
const ref = argv.find((a) => !a.startsWith("--"));
const DRY = flag("dry-run");

async function rest(path) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    headers: { apikey: KEY, authorization: `Bearer ${KEY}`, accept: "application/json" },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.message ?? `${res.status} ${path}`);
  return data;
}

const slugify = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40) || "brand";
const safeName = (s) =>
  basename(String(s))
    .replace(/[^\w.\- ]+/g, "_")
    .slice(0, 120) || "file";
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const writeJson = (file, data) => {
  const next = `${JSON.stringify(data, null, 2)}\n`;
  if (existsSync(file) && readFileSync(file, "utf8") === next) return false;
  if (!DRY) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, next);
  }
  return true;
};
const listFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .map(String)
        .filter((f) => statSync(join(dir, f)).isFile())
    : [];

async function mirror(company, store) {
  const root = companyRoot(company.slug);
  const brandDir = assertInsideCompany(company.slug, "brand");
  let changed = 0;
  const profile = {
    id: company.id,
    slug: company.slug,
    name: company.name,
    legal_name: company.legal_name,
    country: company.country,
    contact_email: company.contact_email,
    contact_phone: company.contact_phone,
    website: company.website,
    about: company.about,
    onboarded_at: company.onboarded_at,
  };
  if (writeJson(join(brandDir, "company.json"), profile)) changed++;

  const brands = await rest(
    `brands?select=id,workspace_id,name,default_language,brand_settings,archived_at&workspace_id=eq.${company.id}&archived_at=is.null&order=created_at`,
  );
  const files = await rest(
    `files?select=id,workspace_id,brand_id,kind,code,language,file_name,mime_type,size_bytes,checksum,r2_key,status&workspace_id=eq.${company.id}&kind=eq.brand&status=eq.ready&order=created_at`,
  );
  for (const b of brands) assertSameCompany(company.id, b, "brand");
  for (const f of files) assertSameCompany(company.id, f, "file");

  for (const b of brands) {
    const dir = assertInsideCompany(company.slug, join("brand", slugify(b.name)));
    const kit = {
      id: b.id,
      name: b.name,
      default_language: b.default_language,
      settings: b.brand_settings ?? {},
    };
    if (writeJson(join(dir, "kit.json"), kit)) changed++;
    const mine = files.filter((f) => f.brand_id === b.id);
    const wanted = new Set();
    for (const f of mine) {
      assertR2Key(company.id, f.r2_key); // company guard (P8-T08): never read outside the company's prefix
      const rel = join("files", (f.code || f.kind).replace(/[^\w-]+/g, "_"), safeName(f.file_name));
      const target = assertInsideCompany(company.slug, join(relative(root, dir), rel));
      wanted.add(rel);
      if (existsSync(target) && f.checksum && sha(readFileSync(target)) === f.checksum) continue;
      console.log(
        `${DRY ? "would get" : "get"}  ${company.slug}/${slugify(b.name)}/${rel.replaceAll("\\", "/")}`,
      );
      changed++;
      if (DRY) continue;
      const body = await store.get(f.r2_key);
      if (f.checksum && sha(body) !== f.checksum)
        throw new Error(`checksum mismatch for ${f.file_name} (${f.id})`);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, body);
    }
    for (const rel of listFiles(join(dir, "files")).map((f) => join("files", f))) {
      if (wanted.has(rel)) continue;
      console.log(
        `${flag("prune") && !DRY ? "remove" : "not in the CRM any more"}  ${company.slug}/${slugify(b.name)}/${rel.replaceAll("\\", "/")}`,
      );
      if (flag("prune") && !DRY) rmSync(join(dir, rel));
    }
  }
  console.log(
    `${company.slug}: ${brands.length} brand(s), ${files.length} file(s), ${changed} change(s)${DRY ? " (dry run)" : ""}`,
  );
}

try {
  const cols =
    "id,name,slug,kind,status,legal_name,country,contact_email,contact_phone,website,about,onboarded_at";
  let companies;
  if (flag("all")) {
    companies = await rest(
      `workspaces?select=${cols}&kind=eq.customer&status=eq.active&order=slug`,
    );
  } else {
    if (!ref) throw new Error("name the company (slug or id), or --all");
    const q = /^[0-9a-f-]{36}$/i.test(ref) ? `id=eq.${ref}` : `slug=eq.${encodeURIComponent(ref)}`;
    companies = await rest(`workspaces?select=${cols}&${q}`);
    if (!companies.length) throw new Error(`no company "${ref}"`);
  }
  const store = DRY ? null : r2FromEnv();
  for (const c of companies) await mirror(c, store);
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exit(1);
}
