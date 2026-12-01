// Minimal S3 client for Cloudflare R2 (AWS Signature V4, region "auto", path-style), Node crypto only.
// Reads R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (workers/.env). Never prints them.
import { createHash, createHmac } from 'node:crypto';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
export const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function r2FromEnv(env = process.env) {
  const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = env;
  const missing = Object.entries({ R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) throw new Error(`Missing in workers/.env: ${missing.join(', ')}`);
  const endpoint = new URL(R2_ENDPOINT);

  async function call(method, key, { body, headers: extra = {} } = {}) {
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const day = amzDate.slice(0, 8);
    const payloadHash = sha256(body ?? '');
    const path = '/' + [R2_BUCKET, ...key.split('/')].map(enc).join('/');
    const headers = { host: endpoint.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
    const signed = Object.keys(headers).sort();
    const canonical = [method, path, '', signed.map((k) => `${k}:${headers[k]}\n`).join(''), signed.join(';'), payloadHash].join('\n');
    const scope = `${day}/auto/s3/aws4_request`;
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
    let k = hmac('AWS4' + R2_SECRET_ACCESS_KEY, day);
    for (const part of ['auto', 's3', 'aws4_request']) k = hmac(k, part);
    const signature = createHmac('sha256', k).update(toSign).digest('hex');
    return fetch(`${endpoint.origin}${path}`, {
      method,
      body: body ?? undefined,
      headers: {
        ...extra,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        authorization: `AWS4-HMAC-SHA256 Credential=${R2_ACCESS_KEY_ID}/${scope}, SignedHeaders=${signed.join(';')}, Signature=${signature}`,
      },
    });
  }

  return {
    bucket: R2_BUCKET,
    async put(key, body, contentType) {
      const res = await call('PUT', key, { body, headers: { 'content-type': contentType } });
      if (!res.ok) throw new Error(`R2 PUT ${res.status}`);
    },
    async get(key) {
      const res = await call('GET', key);
      if (!res.ok) throw new Error(`R2 GET ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    /** Stored size, or null when the object doesn't exist. */
    async size(key) {
      const res = await call('GET', key, { headers: { range: 'bytes=0-0' } });
      await res.arrayBuffer();
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`R2 GET ${res.status}`);
      const total = res.headers.get('content-range')?.match(/\/(\d+)$/)?.[1];
      return Number(total ?? res.headers.get('content-length') ?? 0);
    },
    async remove(key) {
      const res = await call('DELETE', key);
      await res.arrayBuffer();
      if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}`);
    },
  };
}
