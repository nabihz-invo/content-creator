/**
 * Company files on R2 (P8-T04). The API checks the caller, the file type, the size limits and the
 * storage left, then returns a link signed for that one upload; the bytes go straight to R2.
 */
import { apiRequest } from "./api";

export type FileKind = "image" | "audio" | "brand" | "delivery" | "report";

export interface StoredFile {
  id: string;
  workspace_id: string;
  brand_id: string | null;
  project_id: string | null;
  kind: FileKind | "backup";
  code: string | null;
  language: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: "pending" | "ready" | "deleted" | "expired";
  expires_at: string | null;
  created_at: string;
}

async function sha256(file: Blob): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Uploads one file: request a signed link, PUT the bytes to R2, confirm. */
export async function uploadFile(
  file: File,
  target: {
    workspaceId: string;
    kind: FileKind;
    brandId?: string;
    projectId?: string;
    code?: string;
    language?: "en" | "ar";
  },
): Promise<StoredFile> {
  const { file: record, upload_url } = await apiRequest<{ file: StoredFile; upload_url: string }>(
    "/files/uploads",
    {
      json: {
        workspace_id: target.workspaceId,
        kind: target.kind,
        file_name: file.name,
        mime_type: file.type,
        size: file.size,
        ...(target.brandId ? { brand_id: target.brandId } : {}),
        ...(target.projectId ? { project_id: target.projectId } : {}),
        ...(target.code ? { code: target.code } : {}),
        ...(target.language ? { language: target.language } : {}),
        checksum: await sha256(file),
      },
    },
  );
  const put = await fetch(upload_url, {
    method: "PUT",
    body: file,
    headers: { "content-type": file.type },
  });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  const done = await apiRequest<{ file: StoredFile }>(`/files/${record.id}/complete`);
  return done.file;
}

/** A link valid for 15 minutes; download=true saves it under its file name. */
export async function fileUrl(id: string, download = false): Promise<string> {
  const r = await apiRequest<{ url: string }>(`/files/${id}/url${download ? "?download=1" : ""}`, {
    method: "GET",
  });
  return r.url;
}

export function deleteFile(id: string) {
  return apiRequest<{ file: StoredFile }>(`/files/${id}`, { method: "DELETE" });
}

/**
 * Links (1 hour) for many files at once, e.g. a post page's pictures (P8-T05). Files the caller
 * may not see are left out. thumbs=true gives each file's small copy when it has one.
 */
export async function fileLinks(ids: string[], thumbs = false): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (let i = 0; i < ids.length; i += 500) {
    const r = await apiRequest<{ links: Record<string, string> }>("/files/links", {
      json: { ids: ids.slice(i, i + 500), thumbs },
    });
    Object.assign(out, r.links);
  }
  return out;
}
