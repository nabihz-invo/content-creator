import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { formatDateTime } from "@/lib/format";
import { useAudit, useCompanyCards, type AuditRow } from "./admin-api";
import { AdminOnly, AuditChanges } from "./parts";

export const AUDIT_TABLES = [
  "workspaces",
  "workspace_members",
  "brand_members",
  "platform_admins",
  "brands",
  "ai_settings",
  "connected_accounts",
  "plans",
  "subscriptions",
  "payments",
  "approvals",
  "content_projects",
] as const;

function Page({ beforeId, onMore }: { beforeId?: number; onMore: (id: number) => void }) {
  const { t, locale } = useI18n();
  const [params] = useSearchParams();
  const filter = { company: params.get("company") ?? "", table: params.get("table") ?? "" };
  const q = useAudit(filter, beforeId);
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (q.isLoading) return <ListSkeleton rows={4} />;
  const rows: AuditRow[] = q.data ?? [];
  if (!rows.length && !beforeId) return <EmptyState message={t("admin.audit.empty")} />;
  return (
    <>
      <ul className="divide-y rounded-lg border">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-2 p-3 sm:grid-cols-[12rem_1fr]">
            <div className="text-xs text-muted-foreground">
              <div>{formatDateTime(r.at, locale)}</div>
              <div className="truncate" dir="auto">
                {r.actor_name || r.actor_email || t(`admin.actor.${r.actor_kind}` as MessageKey)}
              </div>
              {r.actor_kind === "platform_admin" && <div>{t("admin.actor.platform_admin")}</div>}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm">
                <span className="font-medium">{t(`admin.table.${r.table_name}` as MessageKey)}</span>
                {" · "}
                {t(`admin.action.${r.action}` as MessageKey)}
                {r.company_name && r.workspace_id && (
                  <>
                    {" · "}
                    <Link to={`/admin/companies/${r.workspace_id}`} className="hover:underline" dir="auto">
                      {r.company_name}
                    </Link>
                  </>
                )}
              </p>
              <AuditChanges row={r} />
            </div>
          </li>
        ))}
      </ul>
      {rows.length === 100 && (
        <Button variant="outline" className="mt-3" onClick={() => onMore(rows[rows.length - 1]!.id)}>
          {t("admin.audit.more")}
        </Button>
      )}
    </>
  );
}

function Audit() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const companies = useCompanyCards();
  const [pages, setPages] = useState<number[]>([]);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
    setPages([]);
  };
  return (
    <>
      <PageHeader title={t("admin.audit.title")} subtitle={t("admin.audit.subtitle")} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:w-2/3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="au-company">{t("admin.ledger.company")}</Label>
          <NativeSelect id="au-company" value={params.get("company") ?? ""} onChange={(e) => set("company", e.target.value)}>
            <option value="">{t("common.all")}</option>
            {companies.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="au-table">{t("admin.audit.what")}</Label>
          <NativeSelect id="au-table" value={params.get("table") ?? ""} onChange={(e) => set("table", e.target.value)}>
            <option value="">{t("common.all")}</option>
            {AUDIT_TABLES.map((x) => (
              <option key={x} value={x}>
                {t(`admin.table.${x}` as MessageKey)}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Page onMore={(id) => setPages([id])} />
        {pages.map((id, i) => (
          <Page key={id} beforeId={id} onMore={(next) => setPages((p) => [...p.slice(0, i + 1), next])} />
        ))}
      </div>
    </>
  );
}

export function AdminAuditPage() {
  return (
    <AdminOnly>
      <Audit />
    </AdminOnly>
  );
}
