/** A brand's asset library (P8-T33) and a post's visuals (P8-T18). */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export type AssetKind = "image" | "background" | "music" | "voice" | "other";
export type AssetStatus = "proposed" | "to_make" | "uploaded" | "approved" | "retired";

export interface LibraryEntry {
  id: string;
  brand_id: string;
  code: string;
  kind: AssetKind;
  title: string;
  prompt: string | null;
  where_to_use: string | null;
  licence: string | null;
  status: AssetStatus;
  comment: string | null;
  file_id: string | null;
  project_id: string | null;
  created_at: string;
}

const COLUMNS =
  "id, brand_id, code, kind, title, prompt, where_to_use, licence, status, comment, file_id, project_id, created_at";

export function useLibrary(filter: { brandId?: string; projectId?: string }) {
  const { brandId, projectId } = filter;
  return useQuery({
    queryKey: ["brand-library", brandId ?? null, projectId ?? null],
    enabled: !!brandId || !!projectId,
    refetchInterval: 30_000,
    queryFn: async () => {
      let q = supabase.from("brand_library").select(COLUMNS).neq("status", "retired");
      if (brandId) q = q.eq("brand_id", brandId);
      if (projectId) q = q.eq("project_id", projectId);
      const { data, error } = await q.order("code");
      if (error) throw error;
      return (data ?? []) as LibraryEntry[];
    },
  });
}

/** Whose move it is: the company decides on proposed and uploaded entries. */
export const waitsForCompany = (e: Pick<LibraryEntry, "status">) =>
  e.status === "proposed" || e.status === "uploaded";
