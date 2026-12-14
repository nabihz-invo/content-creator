/**
 * The five steps a company sees (P8-T15): Idea → Plan → Visuals → Post → Ready. The database works
 * the step out (post_step / post_step_state); this file only names, orders and permits them.
 */
import type { MessageKey } from "@/lib/i18n/en";
import type { MemberRole } from "@/types/db";

export const STEPS = ["idea", "plan", "visuals", "post", "ready"] as const;
export type Step = (typeof STEPS)[number];
export type PostStep = Step | "cancelled";
export type StepState = "your_turn" | "working" | "done" | "stopped";
export type Decision = "approved" | "changes_requested" | "declined";

/** Steps the company decides on (Ready has nothing left to decide). */
export type DecisionStep = Exclude<Step, "ready">;

export function stepIndex(step: PostStep): number {
  return step === "cancelled" ? -1 : STEPS.indexOf(step);
}

export function isDecisionStep(step: PostStep): step is DecisionStep {
  return step === "idea" || step === "plan" || step === "visuals" || step === "post";
}

/**
 * What a company role may do on a step (the database checks the same rules): admins and editors
 * start or stop posts (that uses the quota); reviewers approve and ask for changes after the idea;
 * viewers only look.
 */
export function allowedDecisions(role: MemberRole | null, step: PostStep): Decision[] {
  if (!isDecisionStep(step) || !role) return [];
  if (role === "admin" || role === "editor") return ["approved", "changes_requested", "declined"];
  if (role === "reviewer" && step !== "idea") return ["approved", "changes_requested"];
  return [];
}

/** Changes on these steps use one of the post's 3 rounds (an idea's changes don't). */
export function usesRevision(step: PostStep): boolean {
  return step === "plan" || step === "visuals" || step === "post";
}

export interface CompanyPost {
  id: string;
  title: string;
  original_idea: string;
  status: string;
  content_type: string | null;
  post_format: string | null;
  created_at: string;
  updated_at: string;
  post_step: PostStep;
  post_step_state: StepState;
  post_revisions_left: number;
  brands: { id: string; name: string } | null;
}

/** One plain sentence for where the post is ("We are writing the plan", "Waiting for your approval"). */
export function statusKey(step: PostStep, state: StepState): MessageKey {
  if (step === "cancelled" || state === "stopped") return "company.status.stopped";
  // P8-T26: approved, the finished files are being made and uploaded
  if (step === "ready" && state === "working") return "company.status.ready.working";
  if (step === "ready" || state === "done") return "company.status.ready";
  return `company.status.${step}.${state === "your_turn" ? "your_turn" : "working"}` as MessageKey;
}

/** Plan-import titles start with the plan code ("EDU-01 — …"); the company only needs the words. */
export function plainTitle(title: string): string {
  return title.replace(/^[A-Z][A-Z0-9]{1,5}-\d+[A-Z]?\s*[—–:-]\s*/, "").trim() || title;
}
