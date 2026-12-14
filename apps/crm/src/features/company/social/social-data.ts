/** Social media analysis (P8-T31): a brand's pages, uploaded insights, requests and reports. */
import { useQuery } from "@tanstack/react-query";
import { asDataUrl } from "@/features/projects/HtmlPage";
import { fileLinks, type StoredFile } from "@/lib/files";
import { supabase } from "@/lib/supabase";

export const PLATFORMS = [
  "instagram",
  "facebook",
  "tiktok",
  "linkedin",
  "x",
  "youtube",
  "snapchat",
  "website",
  "other",
] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface SocialLink {
  id: string;
  brand_id: string;
  platform: Platform;
  url: string;
  label: string | null;
  competitor: boolean;
}

export type AnalysisRule = "none" | "once" | "monthly" | "monthly_competitors";
export interface AnalysisStatus {
  rule: AnalysisRule;
  busy: boolean;
  last_done: string | null;
  next_from: string | null;
  can_ask: boolean;
}

export interface AnalysisRequest {
  id: string;
  status: "open" | "working" | "done" | "failed" | "cancelled";
  payload: { note?: string; period?: string; file_ids?: string[] };
  result: { report_id?: string } | null;
  error: string | null;
  created_at: string;
  done_at: string | null;
}

export interface SocialReport {
  id: string;
  request_id: string | null;
  period: string;
  version: number;
  title: string;
  summary: string | null;
  metadata: { files?: string[]; fonts?: string[] };
  created_at: string;
}

export interface RequestComment {
  id: string;
  author_kind: "team" | "company" | "agent";
  body: string;
  created_at: string;
}

export const REPORT_ACCEPT = ".png,.jpg,.jpeg,.webp,.pdf,.csv,.xlsx";

export function useSocialLinks(brandId: string | undefined) {
  return useQuery({
    queryKey: ["social-links", brandId],
    enabled: !!brandId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("brand_social_links")
        .select("id, brand_id, platform, url, label, competitor")
        .eq("brand_id", brandId!)
        .order("competitor")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as SocialLink[];
    },
  });
}

export function useAnalysisStatus(brandId: string | undefined) {
  return useQuery({
    queryKey: ["social-status", brandId],
    enabled: !!brandId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("social_analysis_status", {
        p_brand_id: brandId!,
      });
      if (error) throw error;
      return data as AnalysisStatus;
    },
  });
}

export function useReportFiles(workspaceId: string | null, brandId: string | undefined) {
  return useQuery({
    queryKey: ["report-files", workspaceId, brandId],
    enabled: !!workspaceId && !!brandId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("files")
        .select(
          "id, workspace_id, brand_id, project_id, kind, code, language, file_name, mime_type, size_bytes, status, expires_at, created_at",
        )
        .eq("workspace_id", workspaceId!)
        .eq("brand_id", brandId!)
        .eq("kind", "report")
        .eq("status", "ready")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as StoredFile[];
    },
  });
}

export function useAnalysisRequests(brandId: string | undefined) {
  return useQuery({
    queryKey: ["social-requests", brandId],
    enabled: !!brandId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_requests")
        .select("id, status, payload, result, error, created_at, done_at")
        .eq("brand_id", brandId!)
        .eq("kind", "analyse_social")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as AnalysisRequest[];
    },
  });
}

export function useReports(brandId: string | undefined) {
  return useQuery({
    queryKey: ["social-reports", brandId],
    enabled: !!brandId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("social_reports")
        .select("id, request_id, period, version, title, summary, metadata, created_at")
        .eq("brand_id", brandId!)
        .order("period", { ascending: false })
        .order("version", { ascending: false });
      if (error) throw error;
      return (data ?? []) as SocialReport[];
    },
  });
}

export function useRequestComments(requestId: string | null | undefined) {
  return useQuery({
    queryKey: ["request-comments", requestId],
    enabled: !!requestId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_request_comments")
        .select("id, author_kind, body, created_at")
        .eq("request_id", requestId!)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as RequestComment[];
    },
  });
}

/**
 * The report page ready to show: its text, with @@file:<id>@@ swapped for signed R2 links and fonts
 * inlined as data URLs (the sandboxed frame has no origin, so R2 can't allow it to load fonts).
 */
export function useReportPage(report: SocialReport | undefined) {
  const fontIds = report?.metadata.fonts ?? [];
  const fileIds = (report?.metadata.files ?? []).filter((id) => !fontIds.includes(id));
  const page = useQuery({
    queryKey: ["social-report-html", report?.id],
    enabled: !!report,
    staleTime: Infinity, // a saved version never changes
    queryFn: async () => {
      const { data, error } = await supabase
        .from("social_reports")
        .select("html")
        .eq("id", report!.id)
        .single();
      if (error) throw error;
      return (data as { html: string }).html;
    },
  });
  const links = useQuery({
    queryKey: ["file-links", fileIds, false],
    enabled: fileIds.length > 0,
    staleTime: 50 * 60_000,
    queryFn: () => fileLinks(fileIds),
  });
  const fonts = useQuery({
    queryKey: ["file-data-urls", fontIds],
    enabled: fontIds.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      const signed = await fileLinks(fontIds);
      const pairs = await Promise.all(
        Object.entries(signed).map(async ([id, url]) => {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`font ${id}: ${r.status}`);
          return [id, await asDataUrl(await r.blob())] as const;
        }),
      );
      return Object.fromEntries(pairs) as Record<string, string>;
    },
  });
  let srcDoc: string | undefined;
  if (page.data && (fileIds.length === 0 || links.data) && (fontIds.length === 0 || fonts.data))
    srcDoc = page.data.replace(
      /@@file:([0-9a-f-]{36})@@/g,
      (_m, id: string) => links.data?.[id] ?? fonts.data?.[id] ?? "",
    );
  return { srcDoc, error: page.error ?? links.error ?? fonts.error };
}
