#!/usr/bin/env node
// P8-T04: company files on R2 from the owner's PC (service role). Every upload goes through the same
// database checks as the CRM (file_request_upload: file types, size caps, 9 GB bucket cap, plan
// storage) and lands under companies/<company_id>/.
//
//   node --env-file=workers/.env scripts/r2/r2.mjs put <company> <file> --kind image|audio|brand|delivery|backup
//        [--brand <name or id>] [--project <id>] [--code PI-01] [--lang en|ar]
//   node --env-file=workers/.env scripts/r2/r2.mjs get <file-id> [--out <dir>]
//   node --env-file=workers/.env scripts/r2/r2.mjs ls <company> [--kind image]
//   node --env-file=workers/.env scripts/r2/r2.mjs rm <file-id>
//   node --env-file=workers/.env scripts/r2/r2.mjs clean [--apply]     (dry run without --apply)
//   node --env-file=workers/.env scripts/r2/r2.mjs usage
//
// <company> is the company's slug (Platform → Companies) or its id.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { assertR2Key } from '../lib/company-scope.mjs';
import { r2FromEnv } from './s3.mjs';

const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (use --env-file=workers/.env)');
  process.exit(1);
}

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.pdf': 'application/pdf',
  '.zip': 'application/zip', '.gz': 'application/gzip',
};

async function rest(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.message ?? `${res.status}`);
  return data;
}
const rpc = (fn, args = {}) => rest(`rpc/${fn}`, { method: 'POST', body: args });

function args(list) {
  const out = { _: [] };
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = list[i + 1] && !list[i + 1].startsWith('--') ? list[++i] : true;
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}

async function company(ref) {
  if (!ref) throw new Error('name the company (slug or id)');
  const q = /^[0-9a-f-]{36}$/i.test(ref) ? `id=eq.${ref}` : `slug=eq.${encodeURIComponent(ref)}`;
  const [w] = await rest(`workspaces?select=id,name,slug&${q}`);
  if (!w) throw new Error(`no company "${ref}"`);
  return w;
}

async function brandId(companyId, ref) {
  if (!ref) return null;
  const q = /^[0-9a-f-]{36}$/i.test(ref) ? `id=eq.${ref}` : `name=ilike.${encodeURIComponent(ref)}`;
  const [b] = await rest(`brands?select=id&workspace_id=eq.${companyId}&${q}`);
  if (!b) throw new Error(`no brand "${ref}" in this company`);
  return b.id;
}

const mb = (n) => `${(Number(n) / 1048576).toFixed(2)} MB`;

const [cmd, ...rest_] = process.argv.slice(2);
const a = args(rest_);
const store = r2FromEnv();

try {
  if (cmd === 'put') {
    const w = await company(a._[0]);
    const file = a._[1];
    if (!file || !a.kind) throw new Error('usage: put <company> <file> --kind image|audio|brand|delivery|backup');
    const body = readFileSync(file);
    const mime = MIME[extname(file).toLowerCase()];
    if (!mime) throw new Error(`unknown file type: ${extname(file)}`);
    const f = await rpc('file_request_upload', {
      p_actor: null, p_workspace_id: w.id, p_kind: a.kind, p_file_name: basename(file), p_mime_type: mime,
      p_size: statSync(file).size, p_brand_id: await brandId(w.id, a.brand), p_project_id: a.project ?? null,
      p_code: a.code ?? null, p_language: a.lang ?? null,
      p_checksum: createHash('sha256').update(body).digest('hex'),
    });
    assertR2Key(w.id, f.r2_key); // company guard (P8-T08): never write outside the company's prefix
    await store.put(f.r2_key, body, mime);
    const size = await store.size(f.r2_key);
    const ready = await rpc('file_mark_ready', { p_actor: null, p_file_id: f.id, p_actual_size: size });
    console.log(`${ready.status}  ${ready.id}  ${w.slug}  ${a.kind}  ${basename(file)}  ${mb(size)}`);
  } else if (cmd === 'get') {
    const f = await rpc('file_for_download', { p_actor: null, p_file_id: a._[0] });
    assertR2Key(f.workspace_id, f.r2_key);
    const dir = a.out ?? '.';
    mkdirSync(dir, { recursive: true });
    const target = join(dir, basename(f.file_name));
    writeFileSync(target, await store.get(f.r2_key));
    console.log(`saved ${target}`);
  } else if (cmd === 'ls') {
    const w = await company(a._[0]);
    const kind = a.kind ? `&kind=eq.${a.kind}` : '';
    const rows = await rest(`files?select=id,kind,code,language,file_name,size_bytes,status,expires_at,created_at&workspace_id=eq.${w.id}${kind}&status=in.(pending,ready,expired)&order=created_at.desc&limit=200`);
    for (const r of rows) console.log(`${r.status.padEnd(7)} ${r.id}  ${r.kind.padEnd(8)} ${(r.code ?? '').padEnd(10)} ${r.file_name}  ${mb(r.size_bytes)}${r.expires_at ? `  expires ${r.expires_at.slice(0, 10)}` : ''}`);
    console.log(`${rows.length} file(s) in ${w.name}`);
  } else if (cmd === 'rm') {
    // Remove the object first: if R2 refuses, the record is left untouched.
    const f = await rpc('file_for_download', { p_actor: null, p_file_id: a._[0] }).catch(async () => {
      const [row] = await rest(`files?select=*&id=eq.${a._[0]}&status=eq.pending`);
      if (!row) throw new Error('no such file');
      return row;
    });
    assertR2Key(f.workspace_id, f.r2_key);
    await store.remove(f.r2_key);
    await rpc('file_delete', { p_actor: null, p_file_id: f.id });
    console.log(`deleted ${f.id} ${f.file_name}`);
  } else if (cmd === 'clean') {
    const rows = await rpc('files_to_clean');
    for (const r of rows) {
      console.log(`${a.apply ? 'remove' : 'would remove'}  ${r.reason.padEnd(18)} ${r.id}`);
      if (!a.apply) continue;
      await store.remove(r.r2_key);
      await rpc('file_mark_removed', { p_file_id: r.id, p_status: r.reason === 'delivery_expired' ? 'expired' : 'deleted' });
    }
    console.log(`${rows.length} file(s)${a.apply ? ' removed' : ' to remove (dry run; add --apply)'}`);
  } else if (cmd === 'usage') {
    const u = await rpc('admin_storage_usage');
    console.log(`R2: ${mb(u.used_bytes)} of ${mb(u.cap_bytes)} (warning at ${mb(u.warn_bytes)})`);
    for (const c of u.companies) console.log(`  ${c.name}: ${mb(c.used_bytes)} in ${c.files} file(s)`);
  } else {
    console.log('usage: r2.mjs put|get|ls|rm|clean|usage (see the header of this file)');
    process.exit(cmd ? 1 : 0);
  }
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exit(1);
}
