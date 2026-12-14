/** Row types for the tables the CRM reads (see supabase/migrations). */
import type { ProjectStatus, Stage } from "@cc/shared";

/** "client" (P5-T26): someone from the brand who only reviews the approved posts in a calendar. */
export type MemberRole = "admin" | "editor" | "reviewer" | "viewer" | "client";
export type InputSource = "manual" | "telegram" | "csv" | "url";
export type ContentType = "static" | "carousel" | "video";

export interface Profile {
  id: string;
  display_name: string | null;
  locale: "en" | "ar";
  telegram_user_id: number | null;
}

export interface Workspace {
  id: string;
  name: string;
  created_by?: string | null;
  /** P8-T07: 'internal' (AIPHIN) or 'customer' (a company on a plan). */
  kind?: "internal" | "customer" | null;
}

export interface WorkspaceMember {
  user_id: string;
  email: string;
  display_name: string | null;
  role: MemberRole;
  brand_ids: string[];
}

export interface WorkspaceMembership {
  workspace_id: string;
  role: MemberRole;
  workspaces: Workspace;
}

export interface Brand {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  default_language: string;
  brand_settings: BrandSettings;
  settings_version: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BrandSettings {
  voice?: { tone?: string; personality?: string; do?: string[]; dont?: string[] };
  palette?: { name: string; hex: string; role?: string }[];
  typography?: { heading_font?: string; body_font?: string; rules?: string };
  audiences?: { id: string; name: string; description?: string }[];
  platform_rules?: Record<string, string>;
  cta?: { default?: string; preferred?: string[] };
  claims?: { permitted?: string[]; prohibited?: string[]; requires_verification?: string[] };
  languages?: string[];
}

export interface BrandAsset {
  id: string;
  brand_id: string;
  asset_type: "logo" | "font" | "reference_image" | "template" | "other";
  name: string;
  storage_path: string;
  mime_type: string | null;
  file_size: number | null;
  checksum: string | null;
  version: number;
  created_at: string;
}

/** A finished file of imported content (P5-T15): stored, or released with the live post's link. */
export interface ImportedMediaRow {
  id: string;
  project_id: string;
  language: "en" | "ar" | null;
  kind: "image" | "carousel_slide" | "video" | "cover" | "document" | "html";
  slide_index: number | null;
  file_name: string;
  storage_path: string | null;
  /** P8-T05: the page is stored as text in the row (load it with useHtmlPage), not in Storage. */
  has_html: boolean;
  /** sha256 of the stored file or page; a new value means new content. */
  checksum: string;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  /**
   * html pages: `assets` are the brand-assets Storage paths of a page published before P8-T05
   * (@@asset:…@@ tokens); `files` are the R2 page files of a newer page (@@file:<id>@@ tokens), and
   * `fonts` the ones among them that are fonts (inlined, since a sandboxed page can't load them).
   */
  metadata: {
    needs_native_review?: boolean;
    kept_locally?: boolean;
    assets?: string[];
    files?: string[];
    fonts?: string[];
    source?: string;
    /** P8-T34: a motion reel's page, played by the engine's own player (play / pause / restart). */
    reel?: boolean;
    source_sha256?: string;
  };
  live_url: string | null;
  released_at: string | null;
}

export interface ContentProject {
  id: string;
  workspace_id: string;
  brand_id: string | null;
  owner_id: string | null;
  title: string;
  original_idea: string;
  input_source: InputSource;
  source_url: string | null;
  source_reference: string | null;
  source_metadata: Record<string, unknown> & {
    extracted?: {
      title: string | null;
      description: string | null;
      text: string;
      final_url: string;
      fetched_at: string;
    };
    /** Rows imported from an existing content plan (P4-T10). */
    origin?: string;
    plan_id?: string;
    plan_status?: string | null;
    publish_date?: string | null;
    format?: string | null;
    sheet?: string;
    source_file?: string;
    published?: { url: string; at: string; confirmed_by: string };
    /** Live links per language version (P5-T15); "both" = one post for both languages. */
    published_links?: Partial<Record<"en" | "ar" | "both", { url: string; at: string }>>;
    /** Text from the finished post's folder (P5-T15). */
    finished?: {
      captions?: { en?: string; ar?: string; default?: string };
      hashtags?: string;
      source?: string;
      /** "html": the post is reviewed as HTML pages and rendered locally once approved (P5-T25). */
      format?: "html";
    };
    /** Review of the finished files (P5-T17); cleared when a file changes. */
    review?: {
      status: "approved" | "changes_requested";
      note: string | null;
      by: string;
      at: string;
      downloaded?: Partial<Record<"en" | "ar" | "all", string>>;
      /** "client": the client sent it back (P5-T26). */
      from?: "client";
    };
    /** The client's decision on the team-approved version (P5-T26); dropped when the team approves again. */
    client_review?: {
      status: "approved" | "changes_requested";
      note: string | null;
      by: string;
      at: string;
    };
    discarded?: { reason: string; by: string; at: string };
  };
  content_type: ContentType | null;
  objective: string | null;
  audience: string | null;
  language: string | null;
  status: ProjectStatus;
  current_stage: Stage;
  failed_from_status: ProjectStatus | null;
  duplicate_of: string | null;
  import_batch_id: string | null;
  submitted_at: string;
  created_at: string;
  updated_at: string;
}

export interface WorkflowEvent {
  id: string;
  project_id: string | null;
  workflow_job_id: string | null;
  event_type: string;
  event_data: Record<string, unknown>;
  actor_id: string | null;
  created_at: string;
}

export interface WorkflowJob {
  id: string;
  project_id: string | null;
  stage: Stage;
  kind: string;
  status: "queued" | "running" | "succeeded" | "failed" | "needs_attention" | "cancelled";
  attempts: number;
  max_attempts: number;
  error_details: Record<string, unknown> | null;
  next_run_at: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string | null;
}
