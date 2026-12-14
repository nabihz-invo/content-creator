/**
 * Company files on R2 (P8-T04). The database decides (file_* functions: role, company, size and
 * storage limits, visibility); these routes only hand out short signed links for one object.
 *
 *   POST   /api/files/uploads        → { file, upload_url }  (then PUT the bytes to upload_url)
 *   POST   /api/files/:id/complete   → checks the stored size in R2, marks the file ready
 *   GET    /api/files/:id/url        → { url } to view; ?download=1 saves it under its name
 *   POST   /api/files/links          → { links: { id: url } } for many files (a post page's pictures, P8-T05);
 *                                      thumbs: true gives each file's small copy when it has one
 *   DELETE /api/files/:id            → removes the object, keeps the record (status deleted)
 */
import type { Context, Hono } from "hono";
import { requireUser } from "../_shared/auth.ts";
import type { Deps } from "../_shared/deps.ts";
import { ApiError } from "../_shared/errors.ts";
import type { R2Port } from "../_shared/r2.ts";
import { enforceRateLimit } from "../_shared/ratelimit.ts";
import { validate } from "../_shared/validate.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface FileRow {
  id: string;
  workspace_id: string;
  brand_id: string | null;
  project_id: string | null;
  kind: string;
  code: string | null;
  language: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: string | number;
  r2_key: string;
  status: string;
  expires_at: string | null;
  created_at: string;
}

interface UploadBody {
  workspace_id: string;
  kind: string;
  file_name: string;
  mime_type: string;
  size: number;
  brand_id?: string;
  project_id?: string;
  code?: string;
  language?: string;
  checksum?: string;
}

/** What the browser may see of a file: never the R2 key. */
function publicFile(f: FileRow) {
  const { r2_key: _key, ...rest } = f;
  return { ...rest, size_bytes: Number(f.size_bytes) };
}

function idParam(c: Context): string {
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw new ApiError("not_found", "file not found");
  return id;
}

async function body(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new ApiError("validation_failed", "body must be valid JSON");
  }
}

export function registerFilesRoutes(app: Hono, deps: Deps) {
  const { sql } = deps;
  const store = (): R2Port => {
    if (!deps.r2) throw new ApiError("internal", "file storage is not configured");
    return deps.r2;
  };

  app.post("/files/uploads", async (c) => {
    const userId = await requireUser(c.req.raw, deps.auth);
    await enforceRateLimit(sql, `user:${userId}:file-upload`, 120);
    const b = validate<UploadBody>("fileUpload", await body(c));
    const r2 = store();
    const [f] = await sql<FileRow[]>`
      select * from public.file_request_upload(
        ${userId}::uuid, ${b.workspace_id}::uuid, ${b.kind}, ${b.file_name}, ${b.mime_type}, ${b.size}::bigint,
        ${b.brand_id ?? null}::uuid, ${b.project_id ?? null}::uuid, ${b.code ?? null}, ${
      b.language ?? null
    },
        ${b.checksum ?? null})`;
    const uploadUrl = await r2.signPut(f!.r2_key, f!.mime_type, 900);
    return c.json({ file: publicFile(f!), upload_url: uploadUrl, expires_in: 900 }, 201);
  });

  app.post("/files/:id/complete", async (c) => {
    const userId = await requireUser(c.req.raw, deps.auth);
    const id = idParam(c);
    const r2 = store();
    const [row] = await sql<{ r2_key: string }[]>`
      select r2_key from public.files where id = ${id} and created_by = ${userId} and status = 'pending'`;
    if (!row) throw new ApiError("not_found", "file not found");
    const size = await r2.head(row.r2_key);
    if (size === null) throw new ApiError("validation_failed", "the file was not uploaded yet");
    const [f] = await sql<FileRow[]>`
      select * from public.file_mark_ready(${userId}::uuid, ${id}::uuid, ${size}::bigint)`;
    return c.json({ file: publicFile(f!) });
  });

  app.get("/files/:id/url", async (c) => {
    const userId = await requireUser(c.req.raw, deps.auth);
    const id = idParam(c);
    const r2 = store();
    const [f] = await sql<
      FileRow[]
    >`select * from public.file_for_download(${userId}::uuid, ${id}::uuid)`;
    const download = c.req.query("download") === "1";
    const url = await r2.signGet(f!.r2_key, {
      expiresIn: 900,
      contentType: f!.mime_type,
      downloadName: download ? f!.file_name : undefined,
    });
    return c.json({ url, expires_in: 900, file: publicFile(f!) });
  });

  app.post("/files/links", async (c) => {
    const userId = await requireUser(c.req.raw, deps.auth);
    await enforceRateLimit(sql, `user:${userId}:file-links`, 600);
    const b = validate<{ ids: string[]; thumbs?: boolean }>("fileLinks", await body(c));
    const r2 = store();
    // Files the caller may not see are simply left out (the page shows them as missing).
    const rows = await sql<{ id: string; r2_key: string; mime_type: string }[]>`
      select * from public.file_view_keys(${userId}::uuid, ${b.ids}::uuid[], ${b.thumbs ?? false})`;
    const links: Record<string, string> = {};
    await Promise.all(
      rows.map(async (r) => {
        links[r.id] = await r2.signGet(r.r2_key, { expiresIn: 3600, contentType: r.mime_type });
      }),
    );
    return c.json({ links, expires_in: 3600 });
  });

  app.delete("/files/:id", async (c) => {
    const userId = await requireUser(c.req.raw, deps.auth);
    const id = idParam(c);
    const r2 = store();
    // One transaction: if R2 refuses the delete, the record stays as it was (no "deleted" file
    // still sitting in the bucket).
    const f = await sql.begin(async (tx) => {
      const [row] = await tx.unsafe<FileRow[]>(
        "select * from public.file_delete($1::uuid, $2::uuid)",
        [userId, id],
      );
      await r2.remove(row!.r2_key);
      return row!;
    });
    return c.json({ file: publicFile(f) });
  });
}
