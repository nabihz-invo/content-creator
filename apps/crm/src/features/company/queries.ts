import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { CompanyPost, Decision, DecisionStep } from "./steps";

const POST_COLUMNS =
  "id, title, original_idea, status, content_type, post_format, created_at, updated_at, post_step, post_step_state, post_revisions_left, brands(id, name)";

/** The company's posts with their step (RLS keeps them to the user's company and brands). */
export function useCompanyPosts(workspaceId: string | null) {
  return useQuery({
    queryKey: ["company-posts", workspaceId],
    enabled: !!workspaceId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_projects")
        .select(POST_COLUMNS)
        .eq("workspace_id", workspaceId!)
        .order("updated_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as CompanyPost[];
    },
  });
}

export function useCompanyPost(id: string | undefined) {
  return useQuery({
    queryKey: ["company-post", id],
    enabled: !!id,
    // Follow AIPHIN's work while the post is being prepared.
    refetchInterval: (q) =>
      (q.state.data as CompanyPost | null | undefined)?.post_step_state === "working"
        ? 10_000
        : 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("content_projects")
        .select(POST_COLUMNS)
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as CompanyPost | null;
    },
  });
}

export interface PostReview {
  id: string;
  step: DecisionStep;
  decision: Decision;
  comment: string | null;
  created_at: string;
}

/** The company's decisions on a post, newest first. */
export function usePostReviews(projectId: string | undefined) {
  return useQuery({
    queryKey: ["post-reviews", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("post_reviews")
        .select("id, step, decision, comment, created_at")
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as PostReview[];
    },
  });
}
