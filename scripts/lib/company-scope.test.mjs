// node --test scripts/lib/company-scope.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CompanyScopeError, assertInsideCompany, assertR2Key, assertSameCompany, companyRoot, foreignReferences, r2Key,
} from './company-scope.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

test('company folder: inside passes, everything else is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scope-'));
  try {
    mkdirSync(join(dir, 'clients', 'acme', 'posts'), { recursive: true });
    mkdirSync(join(dir, 'clients', 'beta'), { recursive: true });
    assert.equal(companyRoot('acme', dir), join(dir, 'clients', 'acme'));
    assert.ok(assertInsideCompany('acme', 'posts/2026-12/X/source/a.html', dir));
    assert.ok(assertInsideCompany('acme', join(dir, 'clients', 'acme', 'brand', 'logo.svg'), dir));
    for (const p of ['../beta/brand/logo.svg', join(dir, 'clients', 'beta', 'x'), join(dir, 'clients', 'acme-old', 'x'), join(dir, 'posts', 'x'), 'posts/../../beta/x']) {
      assert.throws(() => assertInsideCompany('acme', p, dir), CompanyScopeError, p);
    }
    assert.throws(() => assertInsideCompany('../acme', 'x', dir), CompanyScopeError);
    assert.throws(() => assertInsideCompany('Acme', 'x', dir), CompanyScopeError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a link inside the company folder pointing to another company is refused', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'scope-'));
  try {
    mkdirSync(join(dir, 'clients', 'acme'), { recursive: true });
    mkdirSync(join(dir, 'clients', 'beta', 'brand'), { recursive: true });
    try {
      symlinkSync(join(dir, 'clients', 'beta', 'brand'), join(dir, 'clients', 'acme', 'brand'), 'junction');
    } catch {
      t.skip('this PC cannot create links');
      return;
    }
    assert.throws(() => assertInsideCompany('acme', 'brand/logo.svg', dir), CompanyScopeError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('R2 keys stay under companies/<id>/', () => {
  assert.equal(r2Key(A, 'images', 'BG-01.png'), `companies/${A}/images/BG-01.png`);
  assert.equal(r2Key(A, 'deliveries/2026-12/post.zip'), `companies/${A}/deliveries/2026-12/post.zip`);
  assert.throws(() => r2Key(A, '..', B, 'x'), CompanyScopeError);
  assert.throws(() => r2Key('not-a-uuid', 'x'), CompanyScopeError);
  assert.throws(() => r2Key(A), CompanyScopeError);
  assert.equal(assertR2Key(A, `companies/${A}/images/x.png`), `companies/${A}/images/x.png`);
  for (const k of [`companies/${B}/images/x.png`, `companies/${A}`, `companies/${A}/../${B}/x`, `other/${A}/x`, `companies/${A}//x`]) {
    assert.throws(() => assertR2Key(A, k), CompanyScopeError, k);
  }
});

test('records from another company are refused', () => {
  assert.ok(assertSameCompany(A, { workspace_id: A }));
  assert.ok(assertSameCompany(A, { company_id: A }));
  assert.throws(() => assertSameCompany(A, { workspace_id: B }, 'brand'), /belongs to company/);
  assert.throws(() => assertSameCompany(A, {}), CompanyScopeError);
});

test('HTML pages: only the company own files', () => {
  const clean = `<img src="images/a.webp"><img src="data:image/png;base64,AAA"><link href="https://fonts.googleapis.com/css2?x">
    <div style="background:url('../assets/bg.png')"></div>`;
  // '../assets' climbs out of the post folder: refused too, posts reference their own files or R2 keys
  assert.deepEqual(foreignReferences(clean, { companyId: A, slug: 'acme' }).map((x) => x.reason), ['climbs out of the post folder']);
  const ok = `<img src="images/a.webp"><img src="@@asset:companies/${A}/images/BG-01.png@@"><a href="#top">x</a>`;
  assert.deepEqual(foreignReferences(ok, { companyId: A, slug: 'acme' }), []);
  const bad = `<img src="@@asset:companies/${B}/images/x.png@@">
    <img src="C:\\nabih\\content\\clients\\beta\\logo.png"><img src="/etc/x.png"><img src="file:///c:/x.png">
    <script>fetch("clients/beta/brand/kit.json")</script>`;
  const reasons = foreignReferences(bad, { companyId: A, slug: 'acme' }).map((x) => x.reason).sort();
  assert.ok(reasons.includes('another company R2 key'));
  assert.ok(reasons.includes('another company folder'));
  assert.ok(reasons.includes('absolute path'));
});
