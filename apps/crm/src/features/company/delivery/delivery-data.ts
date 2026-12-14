import { useQuery } from "@tanstack/react-query";
import { fileLinks, type StoredFile } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import type { StepState } from "../steps";

const FILE_COLUMNS =
  "id, workspace_id, brand_id, project_id, kind, code, language, file_name, mime_type, size_bytes, status, expires_at, created_at";

/** The finished files of one post on R2 (P8-T20): per language, plus a zip of the whole post. */
export function useDeliveredFiles(projectId: string | undefined) {
  return useQuery({
    queryKey: ["delivered-files", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("files")
        .select(FILE_COLUMNS)
        .eq("project_id", projectId!)
        .eq("kind", "delivery")
        .in("status", ["ready", "expired"])
        .order("file_name");
      if (error) throw error;
      return (data ?? []) as StoredFile[];
    },
  });
}

/** Small previews for the delivered pictures (links last an hour). */
export function useDeliveryPreviews(files: StoredFile[] | undefined) {
  const ids = (files ?? []).filter((f) => f.status === "ready" && f.mime_type.startsWith("image/")).map((f) => f.id);
  return useQuery({
    queryKey: ["delivery-previews", ids],
    enabled: ids.length > 0,
    staleTime: 30 * 60_000,
    queryFn: () => fileLinks(ids),
  });
}

export interface DeliveryGroups {
  zip: StoredFile | null;
  languages: { language: string | null; files: StoredFile[] }[];
}

/** The zip of the whole post apart; the other files by language (English, Arabic, then files for both). */
export function groupDelivery(files: StoredFile[]): DeliveryGroups {
  const zip =
    files.find((f) => f.mime_type === "application/zip" && f.status === "ready") ??
    files.find((f) => f.mime_type === "application/zip") ??
    null;
  const rest = files.filter((f) => f.mime_type !== "application/zip");
  const order = ["en", "ar", null];
  const languages = order
    .map((language) => ({ language, files: rest.filter((f) => (f.language ?? null) === language) }))
    .filter((g) => g.files.length > 0);
  return { zip, languages };
}

export interface CalendarCompanyPost {
  id: string;
  title: string;
  publish_date: string | null;
  post_step_state: StepState;
  post_format: string | null;
  brand: string | null;
}

/**
 * The company's posts that have a date (P8-T20): the content plan's publish date, or the date the
 * month plan gave the idea. Stopped posts are left out.
 */
export function useCompanyCalendar(workspaceId: string | null) {
  return useQuery({
    queryKey: ["company-calendar", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_projects")
        .select(
          "id, title, post_step_state, post_format, publish:source_metadata->>publish_date, preferred:source_metadata->>preferred_date, brands(name)",
        )
        .eq("workspace_id", workspaceId!)
        .neq("post_step_state", "stopped")
        .limit(2000);
      if (error) throw error;
      type Row = Omit<CalendarCompanyPost, "publish_date" | "brand"> & {
        publish: string | null;
        preferred: string | null;
        brands: { name: string } | null;
      };
      return ((data ?? []) as unknown as Row[])
        .map(({ publish, preferred, brands, ...p }) => ({
          ...p,
          publish_date: publish || preferred || null,
          brand: brands?.name ?? null,
        }))
        .filter((p) => p.publish_date) as CalendarCompanyPost[];
    },
  });
}
