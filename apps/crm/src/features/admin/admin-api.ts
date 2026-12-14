/**
 * Platform admin data (P8-T14). Every call goes to an admin_* RPC that checks the caller is a platform
 * admin itself; the browser never reads another company's tables directly.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type { ProjectStatus } from "@cc/shared";
import type { MemberRole } from "@/types/db";

export const FORMATS = ["image", "carousel", "reel", "story"] as const;
export type PostFormat = (typeof FORMATS)[number];
export const COMPANY_ROLES = ["admin", "editor", "reviewer", "viewer"] as const;
export const COMPANY_STATUSES = ["pending", "active", "suspended"] as const;
export const PAYMENT_METHODS = ["bank_transfer", "whish", "omt", "cash", "card", "other"] as const;

export interface FormatUsage {
  limit: number;
  in_progress: number;
  delivered: number;
  left: number;
}
export interface UsageSummary {
  state:
    | "internal"
    | "active"
    | "payment_pending"
    | "expired"
    | "no_plan"
    | "suspended"
    | "pending_company";
  can_request: boolean;
  unlimited?: boolean;
  plan?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  formats?: Partial<Record<PostFormat, FormatUsage>>;
  ideas?: { limit: number; used: number; left: number };
  revision_rounds?: number;
  max_seats?: number | null;
  max_brands?: number | null;
}

export interface CompanyCard {
  id: string;
  name: string;
  slug: string;
  kind: "internal" | "customer";
  status: string;
  country: string | null;
  members: number;
  brands: number;
  plan_name: string | null;
  period_status: string | null;
  period_start: string | null;
  period_end: string | null;
  usage: UsageSummary | null;
  created_at: string;
}
export interface Company {
  id: string;
  name: string;
  slug: string;
  kind: "internal" | "customer";
  status: string;
  legal_name: string | null;
  country: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  members: number;
  brands: number;
  created_at: string;
  status_changed_at: string | null;
}
export interface CompanyMember {
  user_id: string;
  email: string;
  display_name: string | null;
  role: MemberRole;
  joined_at: string;
  last_sign_in_at: string | null;
  brand_ids: string[];
}
export interface CompanyBrand {
  id: string;
  name: string;
  default_language: string | null;
  languages: string[];
  archived_at: string | null;
  posts: number;
  created_at: string;
}
export interface CompanyPost {
  id: string;
  title: string | null;
  status: ProjectStatus;
  post_format: string | null;
  language: string | null;
  brand_name: string | null;
  created_at: string;
  updated_at: string;
}
export interface Plan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  period: string;
  unlimited: boolean;
  quotas: Partial<Record<PostFormat, number>>;
  revision_rounds: number;
  max_brands: number | null;
  max_seats: number | null;
  languages: string[];
  storage_mb: number | null;
  active: boolean;
  social_analysis: "none" | "once" | "monthly" | "monthly_competitors";
}
export interface Subscription {
  id: string;
  workspace_id: string;
  plan_id: string | null;
  plan_snapshot: { name?: string; price?: number; currency?: string; quotas?: Record<string, number> };
  overrides: { quotas?: Partial<Record<PostFormat, number>> } & Record<string, unknown>;
  status: "pending_payment" | "active" | "cancelled";
  period_start: string;
  period_end: string;
  activated_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
}
export interface Payment {
  id: string;
  workspace_id: string;
  subscription_id: string | null;
  invoice_number: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  paid_on: string;
  notes: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
}
export interface AuditRow {
  id: number;
  at: string;
  actor_id: string | null;
  actor_kind: "platform_admin" | "user" | "service" | "system";
  actor_email: string | null;
  actor_name: string | null;
  workspace_id: string | null;
  company_name: string | null;
  table_name: string;
  row_id: string | null;
  action: "insert" | "update" | "delete";
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const adminKeys = {
  all: ["admin"] as const,
  cards: ["admin", "cards"] as const,
  company: (id: string) => ["admin", "company", id] as const,
  plans: ["admin", "plans"] as const,
  payments: (id?: string) => ["admin", "payments", id ?? "all"] as const,
  audit: (f: AuditFilter) => ["admin", "audit", f] as const,
};

export function useCompanyCards() {
  return useQuery({ queryKey: adminKeys.cards, queryFn: () => rpc<CompanyCard[]>("admin_company_cards") });
}

/** Everything the company page shows, in one go. */
export function useCompany(id: string) {
  return useQuery({
    queryKey: adminKeys.company(id),
    queryFn: async () => {
      const [companies, members, brands, posts, subscriptions, payments, usage] = await Promise.all([
        rpc<Company[]>("admin_companies"),
        rpc<CompanyMember[]>("admin_company_members", { p_company_id: id }),
        rpc<CompanyBrand[]>("admin_company_brands", { p_company_id: id }),
        rpc<CompanyPost[]>("admin_company_posts", { p_company_id: id, p_limit: 50 }),
        rpc<Subscription[]>("admin_subscriptions", { p_company_id: id }),
        rpc<Payment[]>("admin_payments", { p_company_id: id }),
        rpc<UsageSummary | null>("admin_company_usage", { p_company_id: id }),
      ]);
      const company = companies.find((c) => c.id === id) ?? null;
      return { company, members, brands, posts, subscriptions, payments, usage };
    },
  });
}

export function usePlans() {
  return useQuery({ queryKey: adminKeys.plans, queryFn: () => rpc<Plan[]>("admin_plans") });
}

export function usePayments() {
  return useQuery({
    queryKey: adminKeys.payments(),
    queryFn: async () => {
      const [payments, companies] = await Promise.all([
        rpc<Payment[]>("admin_payments"),
        rpc<Company[]>("admin_companies"),
      ]);
      const names = new Map(companies.map((c) => [c.id, c.name]));
      return payments.map((p) => ({ ...p, company_name: names.get(p.workspace_id) ?? "—" }));
    },
  });
}

export interface StorageUsage {
  used_bytes: number;
  cap_bytes: number;
  warn_bytes: number;
  companies: { workspace_id: string; name: string; used_bytes: number; files: number }[];
}
/** P8-T30: R2 use against the 9 GB cap (warning at 7 GB). */
export function useStorageUsage() {
  return useQuery({
    queryKey: [...adminKeys.all, "storage"],
    queryFn: () => rpc<StorageUsage>("admin_storage_usage"),
  });
}

export interface AgentCheck {
  host: string;
  checked_at: string;
  open_requests: number;
  session_started: boolean;
  session_ended_at: string | null;
  exit_code: number | null;
  note: string | null;
}
export interface AgentStatus {
  open_requests: number;
  hosts: AgentCheck[];
  last_session: AgentCheck | null;
}
/** P8-T25: when each computer last checked the queue, and the last Claude session. */
export function useAgentStatus() {
  return useQuery({
    queryKey: [...adminKeys.all, "agent"],
    queryFn: () => rpc<AgentStatus>("admin_agent_status"),
    refetchInterval: 60_000,
  });
}

export interface AuditFilter {
  company?: string;
  table?: string;
}
export function useAudit(f: AuditFilter, beforeId?: number) {
  return useQuery({
    queryKey: [...adminKeys.audit(f), beforeId ?? null],
    queryFn: () =>
      rpc<AuditRow[]>("admin_audit_log", {
        p_company_id: f.company || null,
        p_table: f.table || null,
        p_before_id: beforeId ?? null,
        p_limit: 100,
      }),
  });
}

/** One mutation hook for every admin RPC; refreshes all admin data afterwards. */
export function useAdminAction<A, R = unknown>(run: (args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export const adminRpc = {
  createCompany: (a: {
    name: string;
    slug?: string;
    legal_name?: string;
    country?: string;
    contact_email?: string;
    contact_phone?: string;
  }) =>
    rpc<string>("admin_create_company", {
      p_name: a.name,
      p_slug: a.slug || null,
      p_legal_name: a.legal_name || null,
      p_country: a.country || null,
      p_contact_email: a.contact_email || null,
      p_contact_phone: a.contact_phone || null,
    }),
  updateCompany: (id: string, patch: Record<string, string | null>) =>
    rpc("admin_update_company", { p_company_id: id, p_patch: patch }),
  setStatus: (id: string, status: string) =>
    rpc("admin_set_company_status", { p_company_id: id, p_status: status }),
  setMember: (company: string, user: string, role: MemberRole) =>
    rpc("admin_set_member", { p_company_id: company, p_user_id: user, p_role: role }),
  removeMember: (company: string, user: string) =>
    rpc("admin_remove_member", { p_company_id: company, p_user_id: user }),
  savePlan: (plan: Record<string, unknown>) => rpc<string>("admin_save_plan", { p_plan: plan }),
  assignPlan: (company: string, plan: string, start?: string) =>
    rpc<string>("admin_assign_plan", { p_company_id: company, p_plan_id: plan, p_start: start || null }),
  setOverrides: (sub: string, overrides: Record<string, unknown>) =>
    rpc("admin_set_overrides", { p_subscription_id: sub, p_overrides: overrides }),
  renew: (company: string) => rpc<string>("admin_renew_subscription", { p_company_id: company }),
  cancel: (sub: string, reason: string) =>
    rpc("admin_cancel_subscription", { p_subscription_id: sub, p_reason: reason }),
  recordPayment: (a: {
    sub: string;
    amount: number;
    currency: string;
    method: string;
    paid_on?: string;
    reference?: string;
    notes?: string;
  }) =>
    rpc<{ payment_id: string; invoice_number: string }>("admin_record_payment", {
      p_subscription_id: a.sub,
      p_amount: a.amount,
      p_currency: a.currency,
      p_method: a.method,
      p_paid_on: a.paid_on || null,
      p_reference: a.reference || null,
      p_notes: a.notes || null,
    }),
  voidPayment: (id: string, reason: string) =>
    rpc("admin_void_payment", { p_payment_id: id, p_reason: reason }),
  /** P8-T35: add (id null) or edit a company's brand. */
  saveBrand: (company: string, id: string | null, name: string, languages: string[], main: string) =>
    rpc<string>("admin_save_brand", {
      p_company_id: company,
      p_brand_id: id,
      p_name: name,
      p_languages: languages,
      p_default_language: main,
    }),
  setBrandArchived: (id: string, archived: boolean) =>
    rpc("admin_set_brand_archived", { p_brand_id: id, p_archived: archived }),
  /** New login (the account is created if needed) through the API: sign-up is off (D13). */
  addUser: (company: string, email: string, role: MemberRole, displayName?: string) =>
    apiRequest<{ user_id: string; created: boolean }>(`/admin/companies/${company}/users`, {
      json: { email, role, ...(displayName ? { display_name: displayName } : {}) },
    }),
};
