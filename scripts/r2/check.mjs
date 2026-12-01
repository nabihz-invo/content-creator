#!/usr/bin/env node
// P8-T30: check the R2 keys in workers/.env without printing any secret.
//   node --env-file=workers/.env scripts/r2/check.mjs
// Steps: list the bucket, put / get / delete a 1 KB test file, confirm it is gone,
// and confirm the token is refused on another bucket (scoped to R2_BUCKET only).
import { createHash, createHmac, randomBytes } from 'node:crypto';

const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
const missing = Object.entries({ R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET })
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length) {
  console.error(`Missing in workers/.env: ${missing.join(', ')}`);
  process.exit(1);
}

const endpoint = new URL(R2_ENDPOINT);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// Minimal AWS Signature V4 (region "auto", service "s3"), path-style URLs.
async function s3(method, path, { query = {}, body = '' } = {}) {
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const canonicalPath = path.split('/').map(enc).join('/');
  const canonicalQuery = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(String(query[k]))}`).join('&');
  const headers = { host: endpoint.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const signedHeaders = Object.keys(headers).sort().join(';');
  const canonicalHeaders = Object.keys(headers).sort().map((k) => `${k}:${headers[k]}\n`).join('');
  const canonicalRequest = [method, canonicalPath, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  let key = hmac('AWS4' + R2_SECRET_ACCESS_KEY, day);
  for (const part of ['auto', 's3', 'aws4_request']) key = hmac(key, part);
  const signature = createHmac('sha256', key).update(toSign).digest('hex');
  const url = `${endpoint.origin}${canonicalPath}${canonicalQuery ? '?' + canonicalQuery : ''}`;
  const res = await fetch(url, {
    method,
    body: method === 'PUT' ? body : undefined,
    headers: {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      authorization: `AWS4-HMAC-SHA256 Credential=${R2_ACCESS_KEY_ID}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  });
  const text = await res.text();
  const code = text.match(/<Code>([^<]+)<\/Code>/)?.[1];
  return { status: res.status, text, code };
}

let failed = 0;
const step = (ok, label, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  (' + detail + ')' : ''}`);
};

const testKey = `_check/${Date.now()}-${randomBytes(4).toString('hex')}.txt`;
const content = 'stacko r2 check '.padEnd(1024, '.');

const list = await s3('GET', `/${R2_BUCKET}`, { query: { 'list-type': 2, 'max-keys': 5 } });
step(list.status === 200, `list bucket "${R2_BUCKET}"`, list.status === 200 ? `${(list.text.match(/<KeyCount>(\d+)/) || [])[1] ?? '?'} object(s) seen` : `${list.status} ${list.code ?? ''}`);

const put = await s3('PUT', `/${R2_BUCKET}/${testKey}`, { body: content });
step(put.status === 200, 'upload a 1 KB test file', put.status === 200 ? '' : `${put.status} ${put.code ?? ''}`);

const get = await s3('GET', `/${R2_BUCKET}/${testKey}`);
step(get.status === 200 && get.text === content, 'read it back, same content', get.status === 200 ? '' : `${get.status} ${get.code ?? ''}`);

const del = await s3('DELETE', `/${R2_BUCKET}/${testKey}`);
step(del.status === 204 || del.status === 200, 'delete the test file', `${del.status}`);

const gone = await s3('GET', `/${R2_BUCKET}/${testKey}`);
step(gone.status === 404, 'test file is gone', `${gone.status} ${gone.code ?? ''}`);

const other = await s3('GET', `/stacko-check-other-${randomBytes(3).toString('hex')}`, { query: { 'list-type': 2, 'max-keys': 1 } });
step(other.status === 403, 'token refused on any other bucket (scoped to this bucket only)',
  other.status === 403 ? '' : `${other.status} ${other.code ?? ''}: the token may reach every bucket; limit it to "${R2_BUCKET}" in Cloudflare`);

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
