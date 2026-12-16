import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { FORMATS, type UsageSummary } from "@/features/admin/admin-api";
import { Bar } from "@/features/admin/parts";
import { formatDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { supabase } from "@/lib/supabase";

export function useCompanyUsage(workspaceId: string | null) {
  return useQuery({
    queryKey: ["company-usage", workspaceId],
    enabled: !!workspaceId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("company_usage", { p_workspace_id: workspaceId! });
      if (error) throw error;
      return (data ?? null) as UsageSummary | null;
    },
  });
}

/** Why the company can't request new posts right now, or null (P8-T21). */
export function usageBlock(usage: UsageSummary | null | undefined): MessageKey | null {
  if (!usage || usage.state === "internal") return null;
  if (usage.state !== "active") return `usage.block.${usage.state}` as MessageKey;
  if (!usage.unlimited && usage.ideas && usage.ideas.left <= 0) return "usage.block.limit";
  return null;
}

/** "12 of 30 posts delivered", per format, ideas used and the renewal date; or why it is blocked. */
export function UsageCard({ workspaceId, blockOnly }: { workspaceId: string | null; blockOnly?: boolean }) {
  const { t, locale } = useI18n();
  const q = useCompanyUsage(workspaceId);
  const usage = q.data;
  if (!usage || usage.state === "internal") return null;
  const block = usageBlock(usage);
  if (blockOnly && !block) return null;
  const end = usage.period_end ? formatDay(usage.period_end, locale) : null;
  const rows = FORMATS.filter((f) => usage.formats?.[f]);
  const total = rows.reduce(
    (a, f) => {
      const u = usage.formats![f]!;
      return { limit: a.limit + u.limit, done: a.done + u.delivered, prog: a.prog + u.in_progress };
    },
    { limit: 0, done: 0, prog: 0 },
  );

  return (
    <section data-testid="usage-card" className="flex flex-col gap-3 rounded-[14px] border glass-panel px-4 py-3 text-sm">
      {block && (
        <p data-testid="usage-block" className="flex items-start gap-2 rounded-md bg-warning/10 px-3 py-2 text-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>{t(block, { date: end ?? "—" })}</span>
        </p>
      )}
      {usage.state === "active" && !blockOnly && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">
              {t("usage.title")}
              {usage.plan ? ` · ${usage.plan}` : ""}
            </span>
            {end && <span className="text-muted-foreground">{t("usage.renews", { date: end })}</span>}
          </div>
          {!usage.unlimited && rows.length > 0 && (
            <div className="flex flex-col gap-1">
              <Bar used={total.done} progress={total.prog} limit={total.limit} />
              <p data-testid="usage-line">
                {t("usage.delivered", { done: total.done, limit: total.limit })}
                {total.prog > 0 && (
                  <span className="text-muted-foreground"> · {t("usage.inProgress", { n: total.prog })}</span>
                )}
                <span className="text-muted-foreground">
                  {": "}
                  {rows
                    .map((f) => {
                      const u = usage.formats![f]!;
                      return t("usage.format", {
                        done: u.delivered,
                        limit: u.limit,
                        name: t(`admin.format.${f}` as MessageKey).toLowerCase(),
                      });
                    })
                    .join(", ")}
                </span>
              </p>
            </div>
          )}
          {!usage.unlimited && usage.ideas && (
            <p className="text-muted-foreground">
              {t("usage.ideas", { used: usage.ideas.used, limit: usage.ideas.limit })}
              {usage.ideas.left > 0 && ` · ${t("usage.ideasLeft", { n: usage.ideas.left })}`}
            </p>
          )}
        </>
      )}
    </section>
  );
}
