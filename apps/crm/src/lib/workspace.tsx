import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import type { MemberRole, Profile, WorkspaceMembership } from "@/types/db";
import { useAuth } from "./auth";
import { useI18n } from "./i18n";
import { supabase } from "./supabase";

interface WorkspaceValue {
  userId: string;
  profile: Profile | null;
  workspaceId: string | null;
  workspaceName: string | null;
  /** P8-T15: customer companies get the simple company app; AIPHIN (internal) the full CRM. */
  workspaceKind: "internal" | "customer" | null;
  role: MemberRole | null;
  can: (action: "edit" | "admin") => boolean;
  /** P8-T14: the AIPHIN owner, who manages companies, plans and payments (not a company role). */
  isPlatformAdmin: boolean;
  loading: boolean;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { setLocale } = useI18n();
  const userId = session!.user.id;

  const profile = useQuery({
    queryKey: ["profile", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, locale, telegram_user_id")
        .eq("id", userId)
        .single();
      if (error) throw error;
      return data as Profile;
    },
  });

  const membership = useQuery({
    queryKey: ["membership", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspace_members")
        .select("workspace_id, role, workspaces(id, name, created_by, kind)")
        .eq("user_id", userId)
        .order("created_at");
      if (error) throw error;
      const rows = (data ?? []) as unknown as WorkspaceMembership[];
      // Older accounts also have a personal workspace; the team's one comes first.
      return rows.find((m) => m.workspaces.created_by !== userId) ?? rows[0] ?? null;
    },
  });

  // RLS shows a user only their own platform_admins row, so this is "am I a platform admin".
  const platformAdmin = useQuery({
    queryKey: ["platform-admin", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return false;
      return !!data;
    },
  });

  // The profile's language preference wins once it's loaded.
  useEffect(() => {
    if (profile.data?.locale) setLocale(profile.data.locale);
  }, [profile.data?.locale, setLocale]);

  const role = membership.data?.role ?? null;
  const value: WorkspaceValue = {
    userId,
    profile: profile.data ?? null,
    workspaceId: membership.data?.workspace_id ?? null,
    workspaceName: membership.data?.workspaces?.name ?? null,
    workspaceKind: membership.data?.workspaces?.kind ?? null,
    role,
    can: (action) =>
      action === "admin" ? role === "admin" : role === "admin" || role === "editor",
    isPlatformAdmin: platformAdmin.data === true,
    loading: profile.isLoading || membership.isLoading || platformAdmin.isLoading,
  };
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return ctx;
}
