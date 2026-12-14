import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState, ListSkeleton } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { useI18n, type Locale } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";
import { FORMATS, type AuditRow, type UsageSummary } from "./admin-api";

/** Admin pages render only for platform admins (the RPCs refuse everyone else anyway). */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { isPlatformAdmin, loading } = useWorkspace();
  if (loading) return <ListSkeleton rows={4} />;
  if (!isPlatformAdmin)
    return <EmptyState message={t("admin.only")} icon={<ShieldAlert className="size-5" />} />;
  return <>{children}</>;
}

export function formatDate(iso: string | null | undefined, locale: Locale) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", { dateStyle: "medium" }).format(
    new Date(iso.length === 10 ? `${iso}T00:00:00` : iso),
  );
}

export function formatMoney(amount: number, currency: string, locale: Locale) {
  try {
    return new Intl.NumberFormat(locale === "ar" ? "ar" : "en", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

const STATUS_VARIANT: Record<string, "success" | "warning" | "destructive" | "secondary" | "info"> = {
  active: "success",
  pending: "warning",
  pending_payment: "warning",
  payment_pending: "warning",
  pending_company: "warning",
  suspended: "destructive",
  expired: "destructive",
  cancelled: "secondary",
  no_plan: "secondary",
  internal: "info",
};

/** Company status, period status or usage state, with one colour scheme. */
export function StateBadge({ state }: { state: string | null | undefined }) {
  const { t } = useI18n();
  if (!state) return <Badge variant="outline">—</Badge>;
  return (
    <Badge variant={STATUS_VARIANT[state] ?? "outline"}>
      {t(`admin.state.${state}` as MessageKey)}
    </Badge>
  );
}

export function Bar({ used, progress, limit }: { used: number; progress: number; limit: number }) {
  const pct = (n: number) => (limit > 0 ? Math.min(100, (n / limit) * 100) : 0);
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <div className="bg-primary" style={{ width: `${pct(used)}%` }} />
      <div className="bg-primary/40" style={{ width: `${pct(progress)}%` }} />
    </div>
  );
}

/** "4 of 10 carousels delivered (+2 in progress)", one bar per format, plus the idea cap. */
export function UsageBars({ usage, compact }: { usage: UsageSummary | null; compact?: boolean }) {
  const { t } = useI18n();
  if (!usage) return null;
  if (usage.state === "internal" || usage.unlimited)
    return <p className="text-sm text-muted-foreground">{t("admin.usage.unlimited")}</p>;
  if (!usage.formats)
    return <p className="text-sm text-muted-foreground">{t("admin.usage.none")}</p>;
  const rows = FORMATS.filter((f) => usage.formats?.[f]);
  if (compact) {
    const total = rows.reduce(
      (a, f) => {
        const u = usage.formats![f]!;
        return { limit: a.limit + u.limit, done: a.done + u.delivered, prog: a.prog + u.in_progress };
      },
      { limit: 0, done: 0, prog: 0 },
    );
    return (
      <div className="flex flex-col gap-1">
        <Bar used={total.done} progress={total.prog} limit={total.limit} />
        <p className="text-xs text-muted-foreground">
          {t("admin.usage.total", { done: total.done, prog: total.prog, limit: total.limit })}
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {rows.map((f) => {
        const u = usage.formats![f]!;
        return (
          <div key={f} className="flex flex-col gap-1">
            <div className="flex justify-between gap-2 text-sm">
              <span>{t(`admin.format.${f}` as MessageKey)}</span>
              <span className="text-muted-foreground">
                {t("admin.usage.line", { done: u.delivered, prog: u.in_progress, limit: u.limit })}
              </span>
            </div>
            <Bar used={u.delivered} progress={u.in_progress} limit={u.limit} />
          </div>
        );
      })}
      {usage.ideas && (
        <p className="text-sm text-muted-foreground">
          {t("admin.usage.ideas", { used: usage.ideas.used, limit: usage.ideas.limit })}
        </p>
      )}
    </div>
  );
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** What changed in one audit row, as "field: before → after" lines. */
export function AuditChanges({ row, className }: { row: AuditRow; className?: string }) {
  const keys =
    row.action === "update"
      ? Object.keys(row.after ?? {})
      : Object.keys((row.action === "insert" ? row.after : row.before) ?? {}).filter(
          (k) => !["id", "created_at", "updated_at", "workspace_id"].includes(k),
        );
  return (
    <ul className={cn("flex flex-col gap-0.5 text-xs", className)} dir="ltr">
      {keys.slice(0, 8).map((k) => (
        <li key={k} className="break-all">
          <span className="font-medium">{k}</span>:{" "}
          {row.action === "update" ? (
            <>
              <span className="text-muted-foreground line-through">{show(row.before?.[k])}</span>
              {" → "}
              <span>{show(row.after?.[k])}</span>
            </>
          ) : (
            <span className={row.action === "delete" ? "line-through" : ""}>
              {show((row.action === "insert" ? row.after : row.before)?.[k])}
            </span>
          )}
        </li>
      ))}
      {keys.length > 8 && <li className="text-muted-foreground">+{keys.length - 8}</li>}
    </ul>
  );
}
