/** Month plans (P8-T32): one plan per brand per month, in versions, decided post by post. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export type PlanFormat = "image" | "carousel" | "reel" | "story";
export type ItemStatus = "pending" | "approved" | "declined" | "change_requested";
export type PlanStatus = "in_review" | "approved" | "changes_requested" | "superseded";

export interface PlanAsset {
  kind: "image" | "background" | "music" | "voice" | "other";
  shows: string;
  prompt?: string;
  code?: string;
  reuse?: boolean;
}

export interface PlanItem {
  id: string;
  position: number;
  post_date: string;
  format: PlanFormat;
  language: "en" | "ar" | null;
  topic: string;
  key_message: string;
  notes: string | null;
  assets: PlanAsset[];
  status: ItemStatus;
  comment: string | null;
  project_id: string | null;
}

export interface MonthPlan {
  id: string;
  month: string;
  version: number;
  status: PlanStatus;
  summary: string | null;
  company_note: string | null;
  team_note: string | null;
  change_comment: string | null;
  created_at: string;
  month_plan_items: PlanItem[];
}

/** This month and the next three, as YYYY-MM-01. */
export function planMonths(now = new Date()): string[] {
  return [0, 1, 2, 3].map((i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return d.toISOString().slice(0, 10);
  });
}

/** Months the plan page can show: the last two (to look back) and this month plus three ahead. */
export function filterMonths(now = new Date()): string[] {
  return [-2, -1, 0, 1, 2, 3].map((i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return d.toISOString().slice(0, 10);
  });
}

export function useMonthPlans(brandId: string | undefined, month: string) {
  return useQuery({
    queryKey: ["month-plans", brandId, month],
    enabled: !!brandId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("month_plans")
        .select(
          "id, month, version, status, summary, company_note, team_note, change_comment, created_at, month_plan_items(id, position, post_date, format, language, topic, key_message, notes, assets, status, comment, project_id)",
        )
        .eq("brand_id", brandId!)
        .eq("month", month)
        .order("version", { ascending: false });
      if (error) throw error;
      const plans = (data ?? []) as MonthPlan[];
      for (const p of plans) p.month_plan_items.sort((a, b) => a.position - b.position);
      return plans;
    },
  });
}

/** Whether a plan for this month is being written now. */
export function usePlanBusy(brandId: string | undefined, month: string) {
  return useQuery({
    queryKey: ["month-plan-busy", brandId, month],
    enabled: !!brandId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_requests")
        .select("id, status")
        .eq("brand_id", brandId!)
        .eq("kind", "make_month_plan")
        .in("status", ["open", "working"])
        .eq("payload->>month", month);
      if (error) throw error;
      return (data ?? []).length > 0;
    },
  });
}
