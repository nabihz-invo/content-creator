/** Read-side data hooks. Reads go straight to Postgres through RLS; writes that start workflows use lib/api.ts. */
import {
  type Analysis,
  type Answers,
  type Brief,
  OVERVIEW_GROUPS,
  type Questionnaire,
  type Script,
} from "@cc/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type {
  Brand,
  BrandAsset,
  ContentProject,
  ImportedMediaRow,
  InputSource,
  Tag,
  WorkflowEvent,
  WorkflowJob,
} from "@/types/db";
import type { InboxStage } from "@/features/inbox/stages";
import { supabase } from "./supabase";

export const PAGE_SIZE = 24;

export interface ProjectFilters {
  search?: string;
  statusGroup?: keyof typeof OVERVIEW_GROUPS | "";
  stage?: InboxStage | null;
  source?: InputSource | "";
  contentType?: NonNullable<ContentProject["content_type"]> | "";
  brandId?: string;
  tagId?: string;
  page?: number;
}

export type ProjectListRow = Pick<
  ContentProject,
  | "id"
  | "title"
  | "original_idea"
  | "input_source"
  | "source_url"
  | "status"
  | "brand_id"
  | "duplicate_of"
  | "submitted_at"
  | "content_type"
> & {
  brands: { name: string } | null;
  project_tags: { tags: Tag }[];
  /** From source_metadata: the content plan's format label (e.g. "FAQ Reel") and planned day. */
  format: string | null;
  publish_date: string | null;
  inbox_stage: InboxStage;
};

export function useProjects(workspaceId: string | null, filters: ProjectFilters) {
  return useQuery({
    queryKey: ["projects", workspaceId, filters],
    enabled: !!workspaceId,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = filters.page ?? 0;
      const tagJoin = filters.tagId
        ? "project_tags!inner(tags(id, name, color))"
        : "project_tags(tags(id, name, color))";
      let q = supabase
        .from("content_projects")
        .select(
          `id, title, original_idea, input_source, source_url, status, brand_id, duplicate_of, submitted_at, content_type, format:source_metadata->>format, publish_date:source_metadata->>publish_date, inbox_stage, brands(name), ${tagJoin}`,
          { count: "exact" },
        )
        .eq("workspace_id", workspaceId!)
        .order("submitted_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (filters.search?.trim())
        q = q.textSearch("search", filters.search.trim(), { type: "websearch", config: "simple" });
      if (filters.statusGroup) q = q.in("status", [...OVERVIEW_GROUPS[filters.statusGroup]!]);
      if (filters.stage) q = q.eq("inbox_stage", filters.stage);
      if (filters.source) q = q.eq("input_source", filters.source);
      if (filters.contentType) q = q.eq("content_type", filters.contentType);
      if (filters.brandId) q = q.eq("brand_id", filters.brandId);
      if (filters.tagId) q = q.eq("project_tags.tag_id", filters.tagId);
      const { data, error, count } = await q;
      if (error) throw error;
      return { rows: (data ?? []) as unknown as ProjectListRow[], count: count ?? 0 };
    },
  });
}

/** Ideas per inbox stage. Under "status-counts" so everything that changes a status refreshes it. */
export function useStageCounts(workspaceId: string | null) {
  return useQuery({
    queryKey: ["status-counts", "stages", workspaceId],
    enabled: !!workspaceId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("inbox_stage_counts", {
        p_workspace_id: workspaceId!,
      });
      if (error) throw error;
      return Object.fromEntries(
        ((data ?? []) as { stage: InboxStage; total: number }[]).map((r) => [r.stage, r.total]),
      ) as Partial<Record<InboxStage, number>>;
    },
  });
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: ["project", id],
    enabled: !!id,
    // Follow the pipeline live while the system is working on the project.
    refetchInterval: (q) =>
      q.state.data && WORKING_STATUSES.has((q.state.data as { status: string }).status)
        ? 2500
        : 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_projects")
        .select("*, brands(id, name), project_tags(tags(id, name, color))")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data as
        | (ContentProject & {
            brands: { id: string; name: string } | null;
            project_tags: { tags: Tag }[];
          })
        | null;
    },
  });
}

export function useProjectEvents(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-events", projectId],
    enabled: !!projectId,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workflow_events")
        .select("*")
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as WorkflowEvent[];
    },
  });
}

export function useProjectJobs(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-jobs", projectId],
    enabled: !!projectId,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workflow_jobs")
        .select(
          "id, project_id, stage, kind, status, attempts, max_attempts, error_details, next_run_at, started_at, completed_at, created_at",
        )
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as WorkflowJob[];
    },
  });
}

export function useAttentionJobs(workspaceId: string | null) {
  return useQuery({
    queryKey: ["attention", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workflow_jobs")
        .select(
          "id, stage, status, attempts, error_details, created_at, project_id, content_projects!inner(title, workspace_id)",
        )
        .in("status", ["needs_attention"])
        .eq("content_projects.workspace_id", workspaceId!)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data ?? []) as unknown as (WorkflowJob & { content_projects: { title: string } })[];
    },
  });
}

export function useBrands(workspaceId: string | null) {
  return useQuery({
    queryKey: ["brands", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("brands")
        .select("*")
        .eq("workspace_id", workspaceId!)
        .is("archived_at", null)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Brand[];
    },
  });
}

export function useBrand(id: string | undefined) {
  return useQuery({
    queryKey: ["brand", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("brands").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data as Brand | null;
    },
  });
}

export function useBrandAssets(brandId: string | undefined) {
  return useQuery({
    queryKey: ["brand-assets", brandId],
    enabled: !!brandId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("brand_assets")
        .select("*")
        .eq("brand_id", brandId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as BrandAsset[];
    },
  });
}

export function useBrandHistory(brandId: string | undefined) {
  return useQuery({
    queryKey: ["brand-history", brandId],
    enabled: !!brandId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("brand_settings_history")
        .select("id, version, settings, created_at")
        .eq("brand_id", brandId!)
        .order("version", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useTags(workspaceId: string | null) {
  return useQuery({
    queryKey: ["tags", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tags")
        .select("id, name, color")
        .eq("workspace_id", workspaceId!)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Tag[];
    },
  });
}

// ── Phase 2: configuration, brief, scripts, approvals ──────────────────────

/** Poll faster while the system is working on a project. */
export const WORKING_STATUSES = new Set([
  "analyzing",
  "validating_answers",
  "generating_script",
  "generating_creative",
  "rendering",
  "publishing",
]);

export interface QuestionnaireRow {
  id: string;
  version: number;
  kind: "initial" | "clarification";
  status: "awaiting_answers" | "answered" | "superseded";
  questions: Questionnaire;
  analysis_id: string | null;
  created_at: string;
  questionnaire_answers: {
    id: string;
    answers: Answers;
    is_draft: boolean;
    status: string;
    submitted_at: string | null;
  }[];
}

export function useQuestionnaires(projectId: string | undefined, poll = false) {
  return useQuery({
    queryKey: ["questionnaires", projectId],
    enabled: !!projectId,
    refetchInterval: poll ? 2500 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("questionnaires")
        .select(
          "id, version, kind, status, questions, analysis_id, created_at, questionnaire_answers(id, answers, is_draft, status, submitted_at)",
        )
        .eq("project_id", projectId!)
        .neq("status", "superseded")
        .order("version", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as QuestionnaireRow[];
    },
  });
}

export function useAnalysis(analysisId: string | null | undefined) {
  return useQuery({
    queryKey: ["analysis", analysisId],
    enabled: !!analysisId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_analyses")
        .select("id, version, analysis, model, created_at")
        .eq("id", analysisId!)
        .maybeSingle();
      if (error) throw error;
      return data as {
        id: string;
        version: number;
        analysis: Analysis;
        model: string | null;
        created_at: string;
      } | null;
    },
  });
}

export interface BriefRow {
  id: string;
  version: number;
  brief: Brief;
  validation_status: "valid" | "needs_clarification" | "invalid";
  validation_details: { contradictions?: { en: string; ar: string }[] } | null;
  created_at: string;
}

export function useCurrentBrief(projectId: string | undefined, poll = false) {
  return useQuery({
    queryKey: ["brief", projectId],
    enabled: !!projectId,
    refetchInterval: poll ? 2500 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_briefs")
        .select("id, version, brief, validation_status, validation_details, created_at")
        .eq("project_id", projectId!)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as BriefRow | null;
    },
  });
}

export interface ScriptRow {
  id: string;
  version: number;
  brief_id: string;
  content: Script;
  content_hash: string;
  origin: "ai" | "manual_edit" | "section_regeneration";
  status: "in_review" | "changes_requested" | "approved" | "rejected" | "superseded";
  model: string | null;
  created_at: string;
}

export function useScripts(projectId: string | undefined, poll = false) {
  return useQuery({
    queryKey: ["scripts", projectId],
    enabled: !!projectId,
    refetchInterval: poll ? 2500 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scripts")
        .select("id, version, brief_id, content, content_hash, origin, status, model, created_at")
        .eq("project_id", projectId!)
        .order("version", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ScriptRow[];
    },
  });
}

export interface ApprovalRow {
  id: string;
  stage: "config" | "script" | "creative" | "media" | "publish";
  artifact_type: string;
  artifact_id: string;
  artifact_version: number;
  decision: "approved" | "changes_requested" | "rejected";
  comment: string | null;
  reviewer_id: string;
  created_at: string;
}

export function useApprovals(projectId: string | undefined) {
  return useQuery({
    queryKey: ["approvals", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("approvals")
        .select(
          "id, stage, artifact_type, artifact_id, artifact_version, decision, comment, reviewer_id, created_at",
        )
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ApprovalRow[];
    },
  });
}

// ── Phase 3: creative versions ──────────────────────────────────────────────
export interface CreativeVersionRow {
  id: string;
  version: number;
  script_id: string;
  status:
    | "generating"
    | "in_review"
    | "changes_requested"
    | "approved"
    | "rejected"
    | "superseded"
    | "failed";
  repository_url: string | null;
  commit_sha: string | null;
  source_path: string | null;
  preview_path: string | null;
  content_hash: string | null;
  revision_notes: string | null;
  generator: "template" | "claude-code" | null;
  created_at: string;
  configuration: {
    format?: "static" | "carousel" | "video";
    width?: number;
    height?: number;
    duration_s?: number | null;
    style?: string;
    files?: { path: string; committed: boolean }[];
    thumbnails?: { name: string; query: string; path: string }[];
    checks?: { ok: boolean; files: number; bytes: number };
    generator?: { name: string; summary: string; cost_usd: number | null; turns: number | null };
    base_version?: number | null;
  };
}

export function useCreativeVersions(projectId: string | undefined, poll = false) {
  return useQuery({
    queryKey: ["creatives", projectId],
    enabled: !!projectId,
    refetchInterval: poll ? 2500 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("creative_versions")
        .select(
          "id, version, script_id, status, repository_url, commit_sha, source_path, preview_path, content_hash, revision_notes, generator, created_at, configuration",
        )
        .eq("project_id", projectId!)
        .order("version", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CreativeVersionRow[];
    },
  });
}

/** Finished files of imported content, by language and slide order (P5-T15). */
/**
 * The picture for each project card (storage path in the media bucket): an imported post's cover,
 * image or first slide, else the latest render's thumbnail, image or first slide. Projects without
 * one are left out.
 */
export function useCardImages(projectIds: string[]) {
  return useQuery({
    queryKey: ["card-images", projectIds],
    enabled: projectIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const [imported, rendered] = await Promise.all([
        supabase
          .from("imported_media")
          .select("project_id, kind, slide_index, storage_path")
          .in("project_id", projectIds)
          .in("kind", ["cover", "image", "carousel_slide"])
          .not("storage_path", "is", null),
        supabase
          .from("media_assets")
          .select("project_id, asset_type, slide_index, storage_path, created_at")
          .in("project_id", projectIds)
          .in("asset_type", ["thumbnail", "png", "carousel_slide"])
          .not("status", "in", "(rejected,outdated)")
          .order("created_at", { ascending: false }),
      ]);
      if (imported.error) throw imported.error;
      if (rendered.error) throw rendered.error;
      const rank = (kind: string, slide: number | null) =>
        kind === "cover" || kind === "thumbnail"
          ? 0
          : kind === "image" || kind === "png"
            ? 1
            : 1 + (slide ?? 1);
      const best = new Map<string, { path: string; r: number }>();
      const offer = (project: string, path: string, r: number) => {
        const cur = best.get(project);
        if (!cur || r < cur.r) best.set(project, { path, r });
      };
      for (const m of imported.data ?? [])
        offer(m.project_id, m.storage_path!, rank(m.kind, m.slide_index));
      // Renders only where nothing was imported; newest first, so the first of each rank wins.
      const hasImported = new Set((imported.data ?? []).map((m) => m.project_id));
      for (const a of rendered.data ?? [])
        if (!hasImported.has(a.project_id))
          offer(a.project_id, a.storage_path, rank(a.asset_type, a.slide_index));
      return Object.fromEntries([...best].map(([id, b]) => [id, b.path])) as Record<string, string>;
    },
  });
}

/**
 * The first HTML page of each HTML post (P5-T25) for the project cards: slide 1 in English, else
 * Arabic. Projects without pages are left out.
 */
export function useCardHtml(projectIds: string[]) {
  return useQuery({
    queryKey: ["card-html", projectIds],
    enabled: projectIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("imported_media")
        .select(
          "id, project_id, language, kind, slide_index, file_name, storage_path, has_html, checksum, mime_type, file_size, width, height, duration, metadata, live_url, released_at",
        )
        .in("project_id", projectIds)
        .eq("kind", "html")
        .eq("slide_index", 1)
        .or("storage_path.not.is.null,has_html.is.true");
      if (error) throw error;
      const best: Record<string, ImportedMediaRow> = {};
      for (const m of (data ?? []) as ImportedMediaRow[])
        if (!best[m.project_id] || m.language === "en") best[m.project_id] = m;
      return best;
    },
  });
}

export function useImportedMedia(projectId: string | undefined) {
  return useQuery({
    queryKey: ["imported-media", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("imported_media")
        .select(
          "id, project_id, language, kind, slide_index, file_name, storage_path, has_html, checksum, mime_type, file_size, width, height, duration, metadata, live_url, released_at",
        )
        .eq("project_id", projectId!)
        .order("language", { ascending: true, nullsFirst: true })
        .order("kind")
        .order("slide_index", { ascending: true, nullsFirst: true });
      if (error) throw error;
      return (data ?? []) as ImportedMediaRow[];
    },
  });
}

/** Signed URLs for thumbnails in the private previews bucket (RLS: project members). */
export function useSignedUrls(
  paths: string[],
  bucket: "previews" | "media" | "brand-assets" = "previews",
) {
  return useQuery({
    queryKey: ["signed", bucket, paths],
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
      if (error) throw error;
      return Object.fromEntries(
        (data ?? []).flatMap((d) =>
          d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [],
        ),
      ) as Record<string, string>;
    },
  });
}

/** A stored image's or video's small WebP copy (P5-T28): same bucket, same folder. */
export const thumbPath = (path: string) => `${path}.thumb.webp`;
/** Whether a signed URL from useThumbUrls is the thumbnail (an image, even for a video). */
export const isThumbUrl = (url: string) => url.split("?")[0]!.endsWith(".thumb.webp");

/**
 * Signed URLs for grids and strips (P5-T28): the small thumbnail of each path, or the original
 * when it has none (small files, or not made yet). Keyed by the original path, like
 * useSignedUrls. Use useSignedUrls for viewers and downloads, which need the original.
 */
export function useThumbUrls(paths: string[], bucket: "previews" | "media" | "brand-assets") {
  return useQuery({
    queryKey: ["thumbs", bucket, paths],
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrls([...paths.map(thumbPath), ...paths], 3600);
      if (error) throw error;
      const url = new Map(
        (data ?? []).flatMap((d) =>
          d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [],
        ),
      );
      return Object.fromEntries(
        paths.flatMap((p) => {
          const u = url.get(thumbPath(p)) ?? url.get(p);
          return u ? [[p, u] as const] : [];
        }),
      ) as Record<string, string>;
    },
  });
}

export interface StudioRow {
  id: string;
  title: string;
  status: ContentProject["status"];
  updated_at: string;
  creative_versions: {
    id: string;
    version: number;
    status: string;
    configuration: CreativeVersionRow["configuration"];
  }[];
}

/** Projects with creative work in progress or waiting for review. */
export function useStudioProjects(workspaceId: string | null) {
  return useQuery({
    queryKey: ["studio", workspaceId],
    enabled: !!workspaceId,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_projects")
        .select(
          "id, title, status, updated_at, creative_versions(id, version, status, configuration)",
        )
        .eq("workspace_id", workspaceId!)
        .in("status", ["generating_creative", "creative_in_review", "rendering"])
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as StudioRow[];
    },
  });
}

// ── Phase 4: renders, media, publishing, monitor ──────────────────────────
export interface MediaAssetRow {
  id: string;
  project_id: string;
  render_job_id: string;
  creative_version_id: string;
  asset_type: "png" | "carousel_slide" | "mp4" | "thumbnail" | "contact_sheet" | "manifest";
  slide_index: number | null;
  storage_path: string;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  checksum: string;
  status: "pending_review" | "approved" | "rejected" | "outdated";
  created_at: string;
}

export interface RenderJobRow {
  id: string;
  project_id: string;
  creative_version_id: string;
  workflow_job_id: string | null;
  version: number;
  output_type: "png" | "carousel" | "mp4";
  configuration: {
    width: number;
    height: number;
    slides?: number;
    creative_version?: number;
    commit_sha?: string;
  };
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled" | "outdated";
  progress: number;
  attempts: number;
  error_details: { code?: string; message?: string } | null;
  manifest: {
    items: {
      media_asset_id: string;
      order: number;
      storage_path: string;
      width: number;
      height: number;
      checksum: string;
    }[];
  } | null;
  manifest_hash: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  media_assets: MediaAssetRow[];
}

export function useRenderJobs(projectId: string | undefined, poll = false) {
  return useQuery({
    queryKey: ["renders", projectId],
    enabled: !!projectId,
    refetchInterval: poll ? 2500 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("render_jobs")
        .select(
          "id, project_id, creative_version_id, workflow_job_id, version, output_type, configuration, status, progress, attempts, error_details, manifest, manifest_hash, started_at, completed_at, created_at, media_assets(*)",
        )
        .eq("project_id", projectId!)
        .order("version", { ascending: false });
      if (error) throw error;
      for (const r of (data ?? []) as RenderJobRow[])
        r.media_assets.sort((a, b) => (a.slide_index ?? 0) - (b.slide_index ?? 0));
      return (data ?? []) as RenderJobRow[];
    },
  });
}

export interface PublishingJobRow {
  id: string;
  approval_id: string;
  platform: string;
  caption: string | null;
  hashtags: string[];
  link: string | null;
  status: "draft" | "ready" | "scheduled" | "publishing" | "published" | "failed" | "cancelled";
  manifest_hash: string;
  published_url: string | null;
  published_at: string | null;
  created_at: string;
}

export function usePublishingJobs(projectId: string | undefined) {
  return useQuery({
    queryKey: ["publishing", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("publishing_jobs")
        .select(
          "id, approval_id, platform, caption, hashtags, link, status, manifest_hash, published_url, published_at, created_at",
        )
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as PublishingJobRow[];
    },
  });
}

export interface MediaFilters {
  type: "all" | "png" | "carousel_slide";
  status: "all" | MediaAssetRow["status"];
  search: string;
}

export type LibraryRow = MediaAssetRow & {
  content_projects: { title: string; workspace_id: string };
  render_jobs: { version: number; output_type: string };
  creative_versions: { version: number };
};

export function useMediaLibrary(workspaceId: string | null, f: MediaFilters) {
  return useQuery({
    queryKey: ["media-library", workspaceId, f],
    enabled: !!workspaceId,
    queryFn: async () => {
      let q = supabase
        .from("media_assets")
        .select(
          "*, content_projects!inner(title, workspace_id), render_jobs!inner(version, output_type), creative_versions!inner(version)",
        )
        .eq("content_projects.workspace_id", workspaceId!)
        .in("asset_type", f.type === "all" ? ["png", "carousel_slide", "mp4"] : [f.type])
        .order("created_at", { ascending: false })
        .limit(120);
      if (f.status !== "all") q = q.eq("status", f.status);
      if (f.search.trim()) q = q.ilike("content_projects.title", `%${f.search.trim()}%`);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as LibraryRow[];
    },
  });
}

export type MonitorJob = WorkflowJob & {
  output_reference: Record<string, unknown> | null;
  input_reference: Record<string, unknown> | null;
  locked_by: string | null;
  content_projects: { title: string; status: ContentProject["status"] };
};

export function useMonitorJobs(workspaceId: string | null, status: string, stage: string) {
  return useQuery({
    queryKey: ["monitor", workspaceId, status, stage],
    enabled: !!workspaceId,
    refetchInterval: 5000,
    queryFn: async () => {
      let q = supabase
        .from("workflow_jobs")
        .select(
          "id, project_id, stage, kind, status, attempts, max_attempts, error_details, next_run_at, started_at, completed_at, created_at, output_reference, input_reference, locked_by, content_projects!inner(title, status, workspace_id)",
        )
        .eq("content_projects.workspace_id", workspaceId!)
        .order("created_at", { ascending: false })
        .limit(100);
      if (status !== "all") q = q.eq("status", status);
      if (stage !== "all") q = q.eq("stage", stage);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as MonitorJob[];
    },
  });
}

/** Visual library (P5-T21): catalog entries (BG / GFX / PI) with prompts, usage and status. */
export type LibraryKind = "background" | "graphic" | "post_image";
export type LibraryStatus = "to_generate" | "generated" | "approved" | "ready" | "retired";
export interface LibraryItem {
  id: string;
  brand_id: string;
  code: string;
  kind: LibraryKind;
  status: LibraryStatus;
  title: string;
  collection: string | null;
  pillar: string | null;
  aspect: string | null;
  reference: string | null;
  prompt: string | null;
  negative_prompt: string | null;
  placeholders: string | null;
  use_for: string | null;
  when_to_use: string | null;
  fits_posts: string | null;
  story: string | null;
  text_space: string | null;
  on_image_text: string | null;
  notes: string | null;
  updated_at: string;
}
export interface LibraryFile {
  id: string;
  name: string;
  storage_path: string;
  mime_type: string | null;
  file_size: number | null;
  version: number;
  created_at: string;
  metadata: { code?: string; variant?: "final" | "raw"; library_path?: string };
}

const codeOrder = (c: string) => c.replace(/\d+/, (n) => n.padStart(4, "0"));

export function useLibrary(brandId: string | undefined) {
  return useQuery({
    queryKey: ["library", brandId],
    enabled: !!brandId,
    queryFn: async () => {
      const [items, files] = await Promise.all([
        supabase.from("library_items").select("*").eq("brand_id", brandId!),
        supabase
          .from("brand_assets")
          .select("id, name, storage_path, mime_type, file_size, version, created_at, metadata")
          .eq("brand_id", brandId!)
          .in("asset_type", ["background", "graphic", "post_image"]),
      ]);
      if (items.error) throw items.error;
      if (files.error) throw files.error;
      const byCode = new Map<string, LibraryFile[]>();
      for (const f of (files.data ?? []) as LibraryFile[]) {
        const c = f.metadata.code;
        if (!c) continue;
        byCode.set(c, [...(byCode.get(c) ?? []), f]);
      }
      // Finals first, then raw files.
      for (const list of byCode.values())
        list.sort(
          (a, b) =>
            Number(a.metadata.variant === "raw") - Number(b.metadata.variant === "raw") ||
            a.name.localeCompare(b.name),
        );
      return ((items.data ?? []) as LibraryItem[])
        .sort((a, b) => codeOrder(a.code).localeCompare(codeOrder(b.code)))
        .map((i) => ({ ...i, files: byCode.get(i.code) ?? [] }));
    },
  });
}

// ---------------------------------------------------------------------------
// Publishing calendar and client review (P5-T26)
// ---------------------------------------------------------------------------
export type ClientReview = NonNullable<ContentProject["source_metadata"]["client_review"]>;

/** One post on the calendar. `review` is the team's review (null for clients, who never see it). */
export interface CalendarPost {
  id: string;
  title: string;
  publish_date: string | null;
  status: string;
  content_type: string | null;
  format: string | null;
  client_review: ClientReview | null;
  review: { status: "approved" | "changes_requested"; from?: "client" } | null;
  brand: string | null;
}

/** The team's calendar: every imported post with a publish date (one light query, no files). */
export function useTeamCalendar(workspaceId: string | null) {
  return useQuery({
    queryKey: ["calendar", "team", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_projects")
        .select(
          "id, title, status, content_type, publish_date:source_metadata->>publish_date, format:source_metadata->>format, review:source_metadata->review, client_review:source_metadata->client_review, brands(name)",
        )
        .eq("workspace_id", workspaceId!)
        .eq("source_metadata->>origin", "content_plan_import")
        .not("source_metadata->>publish_date", "is", null)
        .not("status", "in", "(cancelled,failed)")
        .limit(2000);
      if (error) throw error;
      return (
        (data ?? []) as unknown as (Omit<CalendarPost, "brand"> & {
          brands: { name: string } | null;
        })[]
      ).map(({ brands, ...p }) => ({ ...p, brand: brands?.name ?? null })) as CalendarPost[];
    },
  });
}

export interface ClientPost extends CalendarPost {
  captions: { en?: string; ar?: string; default?: string } | null;
  hashtags: string | null;
  team_approved_at: string | null;
}

/** A client's posts: only the safe fields, from client_posts() (clients can't read post rows). */
export function useClientPosts(workspaceId: string | null) {
  return useQuery({
    queryKey: ["calendar", "client", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("client_posts", { p_workspace_id: workspaceId! });
      if (error) throw error;
      return ((data ?? []) as Omit<ClientPost, "review" | "brand">[]).map((p) => ({
        ...p,
        review: null,
        brand: null,
      })) as ClientPost[];
    },
  });
}

export interface PostComment {
  id: string;
  body: string;
  created_at: string;
  author_id: string | null;
  status: "open" | "addressed";
  response: string | null;
}

/** Comments on a post. For a client, RLS returns only the comments clients wrote. */
export function usePostComments(projectId: string | undefined) {
  return useQuery({
    queryKey: ["post-comments", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("idea_comments")
        .select("id, body, created_at, author_id, status, response")
        .eq("project_id", projectId!)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as PostComment[];
    },
  });
}
