// P8-T08: company isolation for the local agent scripts (D11, the owner's most important rule).
// Every script that touches a company's files goes through these checks, so one company's folder, R2
// prefix or brand is never used for another. The database enforces the same rule with RLS
// (supabase/tests/28_company_isolation.test.sql); this is the same wall on the PC side.
//
//   content/clients/<slug>/...        local folder of one company (slug = workspaces.slug)
//   companies/<company_id>/...        R2 key prefix of one company
import { realpathSync, existsSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export class CompanyScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CompanyScopeError';
  }
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** content/ of this project (overridable for tests). */
export const CONTENT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');

export function assertSlug(slug) {
  if (typeof slug !== 'string' || !SLUG.test(slug)) throw new CompanyScopeError(`not a company slug: ${JSON.stringify(slug)}`);
  return slug;
}

export function assertCompanyId(id) {
  if (typeof id !== 'string' || !UUID.test(id)) throw new CompanyScopeError(`not a company id: ${JSON.stringify(id)}`);
  return id;
}

/** The company's local folder: content/clients/<slug>. */
/** A brand's folder name under the company (mirror-kit, the agent's post folders). */
export function brandSlug(name) {
  return (
    String(name)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 40) || 'brand'
  );
}

export function companyRoot(slug, contentDir = CONTENT_DIR) {
  return resolve(contentDir, 'clients', assertSlug(slug));
}

// Follows symlinks/junctions for the part of the path that exists, so a link can't point outside.
function realish(p) {
  let cur = resolve(p);
  const rest = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    rest.unshift(cur.slice(parent.length).replace(/^[\\/]/, ''));
    cur = parent;
  }
  const base = existsSync(cur) ? realpathSync.native(cur) : cur;
  return rest.length ? resolve(base, ...rest) : base;
}

function inside(root, p) {
  const rel = relative(root, p);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..'));
}

/**
 * Throws unless `p` (relative to the company root, or absolute) is inside content/clients/<slug>/.
 * Returns the absolute path.
 */
export function assertInsideCompany(slug, p, contentDir = CONTENT_DIR) {
  const root = companyRoot(slug, contentDir);
  const abs = isAbsolute(p) ? resolve(p) : resolve(root, p);
  const realRoot = realish(root);
  if (!inside(root, abs) || !inside(realRoot, realish(abs))) {
    throw new CompanyScopeError(`path is outside company "${slug}": ${p}`);
  }
  return abs;
}

/** R2 key for a company file: companies/<company_id>/<parts...>. */
export function r2Key(companyId, ...parts) {
  assertCompanyId(companyId);
  const clean = parts.flatMap((x) => String(x).split('/')).filter(Boolean);
  if (!clean.length) throw new CompanyScopeError('empty R2 key');
  for (const part of clean) {
    if (part === '.' || part === '..' || /[\\\0]/.test(part)) throw new CompanyScopeError(`bad R2 key part: ${JSON.stringify(part)}`);
  }
  return ['companies', companyId, ...clean].join('/');
}

/** Throws unless the R2 key is under companies/<company_id>/. */
export function assertR2Key(companyId, key) {
  assertCompanyId(companyId);
  const parts = String(key).split('/');
  if (parts[0] !== 'companies' || parts[1] !== companyId || parts.length < 3 || parts.slice(2).some((x) => !x || x === '.' || x === '..')) {
    throw new CompanyScopeError(`R2 key is outside company ${companyId}: ${key}`);
  }
  return key;
}

/** Throws when a record (row from the queue, a brand, a file) belongs to another company. */
export function assertSameCompany(expectedCompanyId, record, what = 'record') {
  assertCompanyId(expectedCompanyId);
  const got = record?.workspace_id ?? record?.company_id;
  if (got !== expectedCompanyId) {
    throw new CompanyScopeError(`${what} belongs to company ${got ?? '(none)'}, not ${expectedCompanyId}`);
  }
  return record;
}

/**
 * Lists every reference in an HTML page that would leave the company: absolute or file: paths, paths
 * that climb out of the post folder, another company's R2 key or local folder. Returns [] when clean.
 * http(s) links and data: URIs are left alone (fonts/CDN and inlined pictures).
 */
export function foreignReferences(html, { companyId, slug }) {
  assertCompanyId(companyId);
  assertSlug(slug);
  const refs = new Set();
  for (const m of html.matchAll(/\b(?:src|href|poster|data-src)\s*=\s*["']([^"']+)["']/gi)) refs.add(m[1]);
  for (const m of html.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) refs.add(m[1]);
  for (const m of html.matchAll(/@@asset:([^@]+)@@/g)) refs.add(m[1]);
  for (const m of html.matchAll(/companies\/[0-9a-f-]{36}\/[^\s"'<>)]*/gi)) refs.add(m[0]);
  for (const m of html.matchAll(/clients\/[a-z0-9-]+\/[^\s"'<>)]*/gi)) refs.add(m[0]);
  const bad = [];
  for (const ref of refs) {
    const r = ref.trim();
    if (/^(https?:|data:|mailto:|tel:|#|about:blank)/i.test(r)) continue;
    const company = r.match(/companies\/([0-9a-f-]{36})\//i)?.[1];
    if (company && company.toLowerCase() !== companyId) { bad.push({ ref: r, reason: 'another company R2 key' }); continue; }
    const client = r.match(/(?:^|\/)clients\/([a-z0-9-]+)\//i)?.[1];
    if (client && client !== slug) { bad.push({ ref: r, reason: 'another company folder' }); continue; }
    if (/^file:/i.test(r) || /^[a-z]:[\\/]/i.test(r) || r.startsWith('/') || r.startsWith('\\')) { bad.push({ ref: r, reason: 'absolute path' }); continue; }
    if (r.split(/[\\/]/).includes('..')) bad.push({ ref: r, reason: 'climbs out of the post folder' });
  }
  return bad;
}
