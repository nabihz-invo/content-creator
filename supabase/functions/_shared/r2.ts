/**
 * Cloudflare R2 (P8-T04, ADR-0013) over the S3 API with AWS Signature V4 (region "auto", service
 * "s3", path-style URLs), WebCrypto only. Behind a port so tests can fake it.
 *
 * The browser never sees a key: it gets a link signed for one object, one method and a few minutes.
 */
export interface R2Port {
  /** Signed URL to PUT one object (the browser uploads straight to R2). */
  signPut(key: string, contentType: string, expiresIn?: number): Promise<string>;
  /** Signed URL to GET one object; downloadName sets the saved file name. */
  signGet(
    key: string,
    opts?: { expiresIn?: number; downloadName?: string; contentType?: string },
  ): Promise<string>;
  /** Size of the stored object, or null when it doesn't exist. */
  head(key: string): Promise<number | null>;
  remove(key: string): Promise<void>;
}

export interface R2Config {
  endpoint: string; // https://<account>.eu.r2.cloudflarestorage.com
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

const te = new TextEncoder();

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256Hex(s: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", te.encode(s)));
}
async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return crypto.subtle.sign("HMAC", k, te.encode(data));
}
/** RFC 3986 encoding as SigV4 wants it. */
export function enc(s: string): string {
  return encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}

async function signingKey(secret: string, day: string): Promise<ArrayBuffer> {
  let key = await hmac(te.encode("AWS4" + secret) as Uint8Array<ArrayBuffer>, day);
  for (const part of ["auto", "s3", "aws4_request"]) key = await hmac(key, part);
  return key;
}

function stamp(now: Date) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate, day: amzDate.slice(0, 8) };
}

export function r2(cfg: R2Config, now: () => Date = () => new Date()): R2Port {
  const origin = new URL(cfg.endpoint);
  const host = origin.host;
  const pathOf = (key: string) => "/" + [cfg.bucket, ...key.split("/")].map(enc).join("/");

  /** Query-string signed URL (presigned). */
  async function presign(
    method: string,
    key: string,
    expiresIn: number,
    extra: Record<string, string> = {},
  ): Promise<string> {
    const { amzDate, day } = stamp(now());
    const scope = `${day}/auto/s3/aws4_request`;
    const query: Record<string, string> = {
      ...extra,
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential": `${cfg.accessKeyId}/${scope}`,
      "X-Amz-Date": amzDate,
      "X-Amz-Expires": String(Math.min(Math.max(expiresIn, 60), 3600)),
      "X-Amz-SignedHeaders": "host",
    };
    const canonicalQuery = Object.keys(query)
      .sort()
      .map((k) => `${enc(k)}=${enc(query[k]!)}`)
      .join("&");
    const path = pathOf(key);
    const canonicalRequest = [
      method,
      path,
      canonicalQuery,
      `host:${host}\n`,
      "host",
      "UNSIGNED-PAYLOAD",
    ].join("\n");
    const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join(
      "\n",
    );
    const signature = hex(await hmac(await signingKey(cfg.secretAccessKey, day), toSign));
    return `${origin.origin}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  /** Header-signed request from the server (HEAD / DELETE, empty body). */
  async function call(
    method: string,
    key: string,
    extra: Record<string, string> = {},
  ): Promise<Response> {
    const { amzDate, day } = stamp(now());
    const scope = `${day}/auto/s3/aws4_request`;
    const payloadHash = await sha256Hex("");
    const path = pathOf(key);
    const canonicalRequest = [
      method,
      path,
      "",
      `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`,
      "host;x-amz-content-sha256;x-amz-date",
      payloadHash,
    ].join("\n");
    const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join(
      "\n",
    );
    const signature = hex(await hmac(await signingKey(cfg.secretAccessKey, day), toSign));
    return fetch(`${origin.origin}${path}`, {
      method,
      headers: {
        ...extra,
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
        authorization:
          `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`,
      },
    });
  }

  return {
    signPut: (key, _contentType, expiresIn = 900) => presign("PUT", key, expiresIn),
    signGet: (key, opts = {}) => {
      const extra: Record<string, string> = {};
      if (opts.downloadName) {
        const safe = opts.downloadName.replace(/["\\\r\n]/g, "_");
        extra["response-content-disposition"] = `attachment; filename="${safe}"`;
      }
      if (opts.contentType) extra["response-content-type"] = opts.contentType;
      return presign("GET", key, opts.expiresIn ?? 900, extra);
    },
    // A 1-byte ranged GET: fetch drops content-length on HEAD responses, content-range keeps the size.
    async head(key) {
      const res = await call("GET", key, { range: "bytes=0-0" });
      await res.body?.cancel();
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`R2 GET ${res.status}`);
      const total = res.headers.get("content-range")?.match(/\/(\d+)$/)?.[1];
      return total ? Number(total) : Number(res.headers.get("content-length") ?? "0");
    },
    async remove(key) {
      const res = await call("DELETE", key);
      await res.body?.cancel();
      if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}`);
    },
  };
}
