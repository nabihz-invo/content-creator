import { Bot, Building2, HardDrive, Plus, Upload } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatBytes } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { adminRpc, useAdminAction, useAgentStatus, useCompanyCards, useStorageUsage } from "./admin-api";
import { AdminOnly, formatDate, StateBadge, UsageBars } from "./parts";

function NewCompanyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [f, setF] = useState({ name: "", legal_name: "", country: "", contact_email: "", contact_phone: "" });
  const create = useAdminAction(adminRpc.createCompany);
  const field = (k: keyof typeof f, label: string, type = "text", ltr = false) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`nc-${k}`}>{label}</Label>
      <Input
        id={`nc-${k}`}
        type={type}
        dir={ltr ? "ltr" : "auto"}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    </div>
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return;
    create.mutate(
      { ...f, name: f.name.trim() },
      {
        onSuccess: (id) => {
          toast.success(t("admin.company.created"));
          onOpenChange(false);
          navigate(`/admin/companies/${id as string}`);
        },
        onError: (e) => toast.error(e.message),
      },
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("admin.company.new")}</DialogTitle>
            <DialogDescription>{t("admin.company.newHint")}</DialogDescription>
          </DialogHeader>
          {field("name", t("admin.company.name"))}
          {field("legal_name", t("admin.company.legalName"))}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("country", t("admin.company.country"), "text", true)}
            {field("contact_phone", t("admin.company.phone"), "tel", true)}
          </div>
          {field("contact_email", t("admin.company.email"), "email", true)}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!f.name.trim() || create.isPending}>
              {t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** P8-T30: how much of the R2 bucket is used (cap 9 GB, warning from 7 GB). */
function StorageCard() {
  const { t } = useI18n();
  const q = useStorageUsage();
  if (!q.data) return null;
  const { used_bytes: used, cap_bytes: cap, warn_bytes: warn, companies } = q.data;
  const pct = Math.min(100, (used / cap) * 100);
  const high = used >= warn;
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDrive className="size-4" />
          {t("admin.storage.title")}
        </CardTitle>
        <CardDescription>
          {t("admin.storage.line", { used: formatBytes(used), cap: formatBytes(cap) })}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className={high ? "bg-destructive" : "bg-primary"} style={{ width: `${pct}%` }} />
        </div>
        {high && <p className="text-sm text-destructive">{t("admin.storage.warn")}</p>}
        {companies.length > 0 && (
          <ul className="text-sm text-muted-foreground">
            {companies.map((c) => (
              <li key={c.workspace_id} className="flex justify-between gap-2">
                <span dir="auto">{c.name}</span>
                <span>{t("admin.storage.company", { size: formatBytes(c.used_bytes), n: c.files })}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** How long ago, in the CRM's language ("12 minutes ago" / "قبل ١٢ دقيقة"). */
function ago(iso: string, locale: string) {
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (Math.abs(min) < 60) return rtf.format(min, "minute");
  if (Math.abs(min) < 2880) return rtf.format(Math.round(min / 60), "hour");
  return rtf.format(Math.round(min / 1440), "day");
}

/** P8-T25: the schedule on the AIPHIN computers (checks every 30 minutes). */
function AgentCard() {
  const { t, locale } = useI18n();
  const q = useAgentStatus();
  if (!q.data) return null;
  const { open_requests: open, hosts, last_session: last } = q.data;
  const stale = (h: { checked_at: string }) => Date.now() - new Date(h.checked_at).getTime() > 70 * 60000;
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-4" />
          {t("admin.agent.title")}
        </CardTitle>
        <CardDescription>{t("admin.agent.open", { n: open })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {hosts.length === 0 ? (
          <p className="text-muted-foreground">{t("admin.agent.never")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {hosts.map((h) => (
              <li key={h.host} className="flex flex-wrap justify-between gap-2">
                <span className="font-medium" dir="ltr">
                  {h.host}
                </span>
                <span className={stale(h) ? "text-destructive" : "text-muted-foreground"}>
                  {t("admin.agent.checked", { when: ago(h.checked_at, locale) })}
                  {stale(h) && ` · ${t("admin.agent.stale")}`}
                </span>
              </li>
            ))}
          </ul>
        )}
        {last && (
          <p className="text-muted-foreground">
            {last.session_ended_at
              ? t(last.exit_code === 0 ? "admin.agent.lastOk" : "admin.agent.lastFailed", {
                  host: last.host,
                  when: ago(last.checked_at, locale),
                })
              : t("admin.agent.running", { host: last.host, when: ago(last.checked_at, locale) })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Companies() {
  const { t, locale } = useI18n();
  const cards = useCompanyCards();
  const [open, setOpen] = useState(false);

  return (
    <>
      <PageHeader
        title={t("admin.companies.title")}
        subtitle={t("admin.companies.subtitle")}
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus />
            {t("admin.company.new")}
          </Button>
        }
      />
      <NewCompanyDialog open={open} onOpenChange={setOpen} />
      {cards.isError ? (
        <ErrorState error={cards.error} onRetry={() => void cards.refetch()} />
      ) : cards.isLoading ? (
        <ListSkeleton rows={4} />
      ) : !cards.data?.length ? (
        <EmptyState message={t("admin.companies.empty")} icon={<Building2 className="size-5" />} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.data.map((c) => (
            <Link key={c.id} to={`/admin/companies/${c.id}`} className="group">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="truncate" dir="auto">
                      {c.name}
                    </CardTitle>
                    <StateBadge state={c.status} />
                  </div>
                  <CardDescription className="flex flex-wrap items-center gap-2">
                    {c.kind === "internal" && <Badge variant="info">{t("admin.kind.internal")}</Badge>}
                    <span>
                      {t("admin.companies.counts", { users: c.members, brands: c.brands })}
                    </span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium" dir="auto">
                      {c.plan_name ?? t("admin.plan.none")}
                    </span>
                    {c.usage && <StateBadge state={c.usage.state} />}
                  </div>
                  <UsageBars usage={c.usage} compact />
                  {c.period_end && (
                    <p className="text-xs text-muted-foreground">
                      {t("admin.companies.renewal", { date: formatDate(c.period_end, locale) })}
                    </p>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <StorageCard />
      <AgentCard />

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="size-4" />
            {t("admin.uploads.title")}
          </CardTitle>
          <CardDescription>{t("admin.uploads.later")}</CardDescription>
        </CardHeader>
      </Card>
    </>
  );
}

export function AdminCompaniesPage() {
  return (
    <AdminOnly>
      <Companies />
    </AdminOnly>
  );
}
