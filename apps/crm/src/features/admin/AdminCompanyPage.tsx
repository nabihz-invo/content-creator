import { Archive, ArchiveRestore, ArrowLeft, Ban, KeyRound, Pencil, Plus, RefreshCw, Trash2, UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { StatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import type { MemberRole } from "@/types/db";
import {
  adminRpc,
  COMPANY_ROLES,
  COMPANY_STATUSES,
  FORMATS,
  PAYMENT_METHODS,
  useAdminAction,
  useAudit,
  useCompany,
  usePlans,
  type Company,
  type CompanyBrand,
  type Subscription,
} from "./admin-api";
import { AgentAskCard } from "./AgentAskCard";
import { LibraryAdminCard } from "./LibraryAdminCard";
import { AdminOnly, AuditChanges, formatDate, formatMoney, StateBadge, UsageBars } from "./parts";
import { useSecretStatus } from "@/features/company/setup/setup-data";

const onError = (e: Error) => toast.error(e.message);
// The local calendar day (toISOString is UTC: in Beirut after midnight it still gives yesterday)
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function ProfileCard({ company }: { company: Company }) {
  const { t } = useI18n();
  const [f, setF] = useState({
    name: company.name,
    legal_name: company.legal_name ?? "",
    country: company.country ?? "",
    contact_email: company.contact_email ?? "",
    contact_phone: company.contact_phone ?? "",
  });
  useEffect(
    () =>
      setF({
        name: company.name,
        legal_name: company.legal_name ?? "",
        country: company.country ?? "",
        contact_email: company.contact_email ?? "",
        contact_phone: company.contact_phone ?? "",
      }),
    [company],
  );
  const save = useAdminAction((patch: Record<string, string | null>) =>
    adminRpc.updateCompany(company.id, patch),
  );
  const status = useAdminAction((s: string) => adminRpc.setStatus(company.id, s));
  const field = (k: keyof typeof f, label: string, ltr = false) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`cp-${k}`}>{label}</Label>
      <Input
        id={`cp-${k}`}
        dir={ltr ? "ltr" : "auto"}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    </div>
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    const patch = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
    save.mutate(patch, { onSuccess: () => toast.success(t("common.saved")), onError });
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.company.profile")}</CardTitle>
        <CardDescription dir="ltr">{company.slug}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="cp-status">{t("admin.company.status")}</Label>
          <NativeSelect
            id="cp-status"
            value={company.status}
            disabled={status.isPending || company.kind === "internal"}
            onChange={(e) => {
              const s = e.target.value;
              if (s === "suspended" && !window.confirm(t("admin.company.suspendConfirm"))) return;
              status.mutate(s, { onError });
            }}
          >
            {COMPANY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`admin.state.${s}` as MessageKey)}
              </option>
            ))}
          </NativeSelect>
          <p className="text-xs text-muted-foreground">{t("admin.company.statusHint")}</p>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {field("name", t("admin.company.name"))}
          {field("legal_name", t("admin.company.legalName"))}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("country", t("admin.company.country"), true)}
            {field("contact_phone", t("admin.company.phone"), true)}
          </div>
          {field("contact_email", t("admin.company.email"), true)}
          <Button type="submit" className="w-fit" disabled={save.isPending}>
            {t("common.save")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PlanCard({
  companyId,
  current,
  subscriptions,
  usage,
}: {
  companyId: string;
  current: Subscription | undefined;
  subscriptions: Subscription[];
  usage: Parameters<typeof UsageBars>[0]["usage"];
}) {
  const { t, locale } = useI18n();
  const plans = usePlans();
  const [planId, setPlanId] = useState("");
  const [start, setStart] = useState(today());
  const [extra, setExtra] = useState<Record<string, string>>({});
  useEffect(() => {
    const q = current?.overrides?.quotas ?? {};
    setExtra(Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])));
  }, [current]);

  const assign = useAdminAction(() => adminRpc.assignPlan(companyId, planId, start));
  const renew = useAdminAction(() => adminRpc.renew(companyId));
  const cancel = useAdminAction((a: { id: string; reason: string }) => adminRpc.cancel(a.id, a.reason));
  const overrides = useAdminAction((a: { id: string; quotas: Record<string, number> }) =>
    adminRpc.setOverrides(a.id, Object.keys(a.quotas).length ? { quotas: a.quotas } : {}),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.plan.title")}</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">
          {usage && <StateBadge state={usage.state} />}
          {current && (
            <span>
              {current.plan_snapshot.name} ·{" "}
              {t("admin.plan.period", {
                from: formatDate(current.period_start, locale),
                to: formatDate(current.period_end, locale),
              })}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <UsageBars usage={usage} />

        {current && current.status !== "cancelled" && (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <p className="text-sm font-medium">{t("admin.plan.extra")}</p>
            <p className="text-xs text-muted-foreground">{t("admin.plan.extraHint")}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FORMATS.map((f) => (
                <div key={f} className="flex flex-col gap-1">
                  <Label htmlFor={`ov-${f}`} className="text-xs">
                    {t(`admin.format.${f}` as MessageKey)}
                  </Label>
                  <Input
                    id={`ov-${f}`}
                    type="number"
                    min={0}
                    dir="ltr"
                    placeholder={String(current.plan_snapshot.quotas?.[f] ?? 0)}
                    value={extra[f] ?? ""}
                    onChange={(e) => setExtra({ ...extra, [f]: e.target.value })}
                  />
                </div>
              ))}
            </div>
            <Button
              size="sm"
              variant="outline"
              className="w-fit"
              disabled={overrides.isPending}
              onClick={() => {
                const quotas = Object.fromEntries(
                  Object.entries(extra)
                    .filter(([, v]) => v.trim() !== "")
                    .map(([k, v]) => [k, Number(v)]),
                );
                overrides.mutate(
                  { id: current.id, quotas },
                  { onSuccess: () => toast.success(t("common.saved")), onError },
                );
              }}
            >
              {t("admin.plan.saveExtra")}
            </Button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={renew.isPending || subscriptions.length === 0}
            onClick={() =>
              renew.mutate(undefined, { onSuccess: () => toast.success(t("admin.plan.renewed")), onError })
            }
          >
            <RefreshCw />
            {t("admin.plan.renew")}
          </Button>
          {current && current.status !== "cancelled" && (
            <Button
              variant="outline"
              size="sm"
              disabled={cancel.isPending}
              onClick={() => {
                const reason = window.prompt(t("admin.plan.cancelReason"));
                if (reason?.trim()) cancel.mutate({ id: current.id, reason: reason.trim() }, { onError });
              }}
            >
              <Ban />
              {t("admin.plan.cancel")}
            </Button>
          )}
        </div>

        <form
          className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (planId)
              assign.mutate(undefined, {
                onSuccess: () => toast.success(t("admin.plan.assigned")),
                onError,
              });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="pl-plan">{t("admin.plan.assign")}</Label>
            <NativeSelect id="pl-plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              <option value="">—</option>
              {plans.data
                ?.filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.unlimited ? t("admin.plans.unlimited") : formatMoney(p.price, p.currency, locale)}
                  </option>
                ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pl-start">{t("admin.plan.start")}</Label>
            <Input id="pl-start" type="date" dir="ltr" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <Button type="submit" disabled={!planId || assign.isPending}>
            {t("admin.plan.assignButton")}
          </Button>
          <p className="text-xs text-muted-foreground sm:col-span-3">{t("admin.plan.assignHint")}</p>
        </form>

        {subscriptions.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">{t("admin.plan.history")}</p>
            <ul className="divide-y rounded-lg border text-sm">
              {subscriptions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
                  <span dir="auto">
                    {s.plan_snapshot.name} ·{" "}
                    {t("admin.plan.period", {
                      from: formatDate(s.period_start, locale),
                      to: formatDate(s.period_end, locale),
                    })}
                  </span>
                  <StateBadge state={s.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PaymentsCard({
  subscriptions,
  payments,
}: {
  subscriptions: Subscription[];
  payments: NonNullable<ReturnType<typeof useCompany>["data"]>["payments"];
}) {
  const { t, locale } = useI18n();
  const open = subscriptions.filter((s) => s.status !== "cancelled");
  const [f, setF] = useState({ sub: "", amount: "", currency: "USD", method: "bank_transfer", paid_on: today(), reference: "" });
  useEffect(() => {
    const s = open[0];
    if (s && !f.sub)
      setF((x) => ({
        ...x,
        sub: s.id,
        amount: s.plan_snapshot.price ? String(s.plan_snapshot.price) : x.amount,
        currency: s.plan_snapshot.currency ?? x.currency,
      }));
  }, [subscriptions]);
  const record = useAdminAction(adminRpc.recordPayment);
  const voidIt = useAdminAction((a: { id: string; reason: string }) => adminRpc.voidPayment(a.id, a.reason));

  function submit(e: FormEvent) {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!f.sub || !(amount > 0)) return;
    record.mutate(
      { ...f, amount },
      {
        onSuccess: (r) => {
          toast.success(t("admin.payments.recorded", { invoice: r.invoice_number }));
          setF((x) => ({ ...x, reference: "" }));
        },
        onError,
      },
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.payments.title")}</CardTitle>
        <CardDescription>{t("admin.payments.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {open.length > 0 ? (
          <form onSubmit={submit} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="py-sub">{t("admin.payments.forPeriod")}</Label>
              <NativeSelect id="py-sub" value={f.sub} onChange={(e) => setF({ ...f, sub: e.target.value })}>
                {open.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.plan_snapshot.name} · {formatDate(s.period_start, locale)} –{" "}
                    {formatDate(s.period_end, locale)} · {t(`admin.state.${s.status}` as MessageKey)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="py-amount">{t("admin.payments.amount")}</Label>
              <div className="flex gap-2">
                <Input
                  id="py-amount"
                  type="number"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  value={f.amount}
                  onChange={(e) => setF({ ...f, amount: e.target.value })}
                />
                <Input
                  aria-label={t("admin.payments.currency")}
                  className="w-20"
                  dir="ltr"
                  maxLength={3}
                  value={f.currency}
                  onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="py-method">{t("admin.payments.method")}</Label>
              <NativeSelect id="py-method" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {t(`admin.method.${m}` as MessageKey)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="py-date">{t("admin.payments.paidOn")}</Label>
              <Input id="py-date" type="date" dir="ltr" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="py-ref">{t("admin.payments.reference")}</Label>
              <Input id="py-ref" dir="ltr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
            </div>
            <Button type="submit" className="w-fit" disabled={record.isPending || !(Number(f.amount) > 0)}>
              {t("admin.payments.record")}
            </Button>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">{t("admin.payments.needPlan")}</p>
        )}
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("admin.payments.none")}</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 p-2">
                <span className="font-medium" dir="ltr">
                  {p.invoice_number}
                </span>
                <span className={p.voided_at ? "line-through text-muted-foreground" : ""}>
                  {formatMoney(p.amount, p.currency, locale)}
                </span>
                <span className="text-muted-foreground">
                  {t(`admin.method.${p.method}` as MessageKey)} · {formatDate(p.paid_on, locale)}
                </span>
                <span className="flex-1" />
                {p.voided_at ? (
                  <Badge variant="destructive" title={p.void_reason ?? ""}>
                    {t("admin.payments.voided")}
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={voidIt.isPending}
                    onClick={() => {
                      const reason = window.prompt(t("admin.payments.voidReason"));
                      if (reason?.trim()) voidIt.mutate({ id: p.id, reason: reason.trim() }, { onError });
                    }}
                  >
                    {t("admin.payments.void")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function UsersCard({
  companyId,
  members,
  brands,
}: {
  companyId: string;
  members: NonNullable<ReturnType<typeof useCompany>["data"]>["members"];
  brands: NonNullable<ReturnType<typeof useCompany>["data"]>["brands"];
}) {
  const { t, locale } = useI18n();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<MemberRole>("editor");
  const add = useAdminAction(() => adminRpc.addUser(companyId, email.trim(), role, name.trim() || undefined));
  const setMember = useAdminAction((a: { user: string; role: MemberRole }) =>
    adminRpc.setMember(companyId, a.user, a.role),
  );
  const remove = useAdminAction((user: string) => adminRpc.removeMember(companyId, user));
  const brandName = new Map(brands.map((b) => [b.id, b.name]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.users.title")}</CardTitle>
        <CardDescription>{t("admin.users.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!email.trim()) return;
            add.mutate(undefined, {
              onSuccess: (r) => {
                toast.success(t(r.created ? "admin.users.created" : "admin.users.added", { email: email.trim() }));
                setEmail("");
                setName("");
              },
              onError,
            });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="us-email">{t("team.email")}</Label>
            <Input id="us-email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="us-name">{t("admin.users.name")}</Label>
            <Input id="us-name" dir="auto" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="us-role">{t("team.role")}</Label>
            <NativeSelect id="us-role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
              {COMPANY_ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit" className="w-fit self-end" disabled={!email.trim() || add.isPending}>
            <UserPlus />
            {t("admin.users.add")}
          </Button>
        </form>
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("admin.users.none")}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {members.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" dir="auto">
                    {m.display_name || m.email}
                  </p>
                  <p className="truncate text-xs text-muted-foreground" dir="ltr">
                    {m.email}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.last_sign_in_at
                      ? t("admin.users.lastSeen", { date: formatDate(m.last_sign_in_at, locale) })
                      : t("admin.users.neverSignedIn")}
                    {m.brand_ids.length > 0 && ` · ${m.brand_ids.map((b) => brandName.get(b) ?? "?").join(", ")}`}
                  </p>
                </div>
                {m.role === "client" ? (
                  <Badge variant="secondary">{t("role.client")}</Badge>
                ) : (
                  <NativeSelect
                    aria-label={t("team.role")}
                    className="w-40"
                    value={m.role}
                    disabled={setMember.isPending}
                    onChange={(e) => setMember.mutate({ user: m.user_id, role: e.target.value as MemberRole }, { onError })}
                  >
                    {COMPANY_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t(`role.${r}`)}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.remove")}
                  onClick={() => {
                    if (window.confirm(t("team.removeConfirm"))) remove.mutate(m.user_id, { onError });
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

type BrandLangs = "en" | "ar" | "en,ar";
const langsOf = (b: CompanyBrand): BrandLangs =>
  b.languages.includes("en") && b.languages.includes("ar") ? "en,ar" : b.languages.includes("ar") ? "ar" : "en";

/** P8-T35: the platform admin adds, renames and archives the company's brands. The rest of the brand
 * kit (colours, fonts, tone) is filled in by the company in its setup. */
function BrandsCard({ companyId, brands }: { companyId: string; brands: CompanyBrand[] }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [langs, setLangs] = useState<BrandLangs>("en,ar");
  const [main, setMain] = useState<"en" | "ar">("en");
  const save = useAdminAction(() =>
    adminRpc.saveBrand(companyId, editing, name.trim(), langs.split(","), langs === "en,ar" ? main : langs),
  );
  const archive = useAdminAction((a: { id: string; archived: boolean }) => adminRpc.setBrandArchived(a.id, a.archived));
  const reset = () => {
    setEditing(null);
    setName("");
    setLangs("en,ar");
    setMain("en");
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    save.mutate(undefined, {
      onSuccess: () => {
        toast.success(t(editing ? "admin.brands.saved" : "admin.brands.added", { name: name.trim() }));
        reset();
      },
      onError,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.brands.title")}</CardTitle>
        <CardDescription>{t("admin.brands.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2" onSubmit={submit}>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="br-name">{t("admin.brands.name")}</Label>
            <Input id="br-name" dir="auto" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="br-langs">{t("admin.brands.languages")}</Label>
            <NativeSelect id="br-langs" value={langs} onChange={(e) => setLangs(e.target.value as BrandLangs)}>
              <option value="en,ar">{t("admin.brands.langs.both")}</option>
              <option value="en">{t("imported.lang.en")}</option>
              <option value="ar">{t("imported.lang.ar")}</option>
            </NativeSelect>
          </div>
          {langs === "en,ar" && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="br-main">{t("admin.brands.main")}</Label>
              <NativeSelect id="br-main" value={main} onChange={(e) => setMain(e.target.value as "en" | "ar")}>
                <option value="en">{t("imported.lang.en")}</option>
                <option value="ar">{t("imported.lang.ar")}</option>
              </NativeSelect>
            </div>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={!name.trim() || save.isPending}>
              {editing ? <Pencil /> : <Plus />}
              {editing ? t("common.save") : t("admin.brands.add")}
            </Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={reset}>
                {t("common.cancel")}
              </Button>
            )}
          </div>
        </form>
        {brands.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("admin.brands.none")}</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {brands.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2 p-2">
                <div className="min-w-0 flex-1">
                  <p dir="auto" className={b.archived_at ? "text-muted-foreground line-through" : "font-medium"}>
                    {b.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <bdi dir="ltr">{b.languages.map((l) => l.toUpperCase()).join(" + ")}</bdi> · <bdi>{t("admin.brands.posts", { n: b.posts })}</bdi>
                    {b.archived_at && ` · ${t("admin.brands.archived")}`}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.edit")}
                  onClick={() => {
                    setEditing(b.id);
                    setName(b.name);
                    setLangs(langsOf(b));
                    setMain(b.default_language === "ar" ? "ar" : "en");
                  }}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t(b.archived_at ? "admin.brands.restore" : "admin.brands.archive")}
                  title={t(b.archived_at ? "admin.brands.restore" : "admin.brands.archive")}
                  disabled={archive.isPending}
                  onClick={() => {
                    if (!b.archived_at && !window.confirm(t("admin.brands.archiveConfirm", { name: b.name }))) return;
                    archive.mutate({ id: b.id, archived: !b.archived_at }, { onError });
                  }}
                >
                  {b.archived_at ? <ArchiveRestore /> : <Archive />}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function HistoryCard({ companyId }: { companyId: string }) {
  const { t, locale } = useI18n();
  const audit = useAudit({ company: companyId });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.audit.title")}</CardTitle>
        <CardDescription>
          <Link to={`/admin/audit?company=${companyId}`} className="underline">
            {t("admin.audit.all")}
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent>
        {audit.isLoading ? (
          <ListSkeleton rows={3} />
        ) : !audit.data?.length ? (
          <p className="text-sm text-muted-foreground">{t("admin.audit.empty")}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {audit.data.slice(0, 15).map((r) => (
              <li key={r.id} className="flex flex-col gap-1 p-2">
                <p className="text-xs text-muted-foreground">
                  {formatDate(r.at, locale)} · {r.actor_name || r.actor_email || t(`admin.actor.${r.actor_kind}` as MessageKey)}
                </p>
                <p className="text-sm">
                  {t(`admin.table.${r.table_name}` as MessageKey)} · {t(`admin.action.${r.action}` as MessageKey)}
                </p>
                <AuditChanges row={r} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function CompanyView({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const q = useCompany(id);
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (q.isLoading || !q.data) return <ListSkeleton rows={6} />;
  const { company, members, brands, posts, subscriptions, payments, usage } = q.data;
  if (!company) return <EmptyState message={t("admin.company.notFound")} />;
  const todayIso = today();
  const current =
    subscriptions.find(
      (s) => s.status === "active" && s.period_start <= todayIso && todayIso < s.period_end,
    ) ?? subscriptions.find((s) => s.status !== "cancelled");

  return (
    <>
      <Link to="/admin" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" />
        {t("admin.companies.title")}
      </Link>
      <PageHeader
        title={company.name}
        subtitle={[company.legal_name, company.country].filter(Boolean).join(" · ") || undefined}
        actions={
          <div className="flex items-center gap-2">
            {company.kind === "internal" && <Badge variant="info">{t("admin.kind.internal")}</Badge>}
            <StateBadge state={company.status} />
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <PlanCard companyId={id} current={current} subscriptions={subscriptions} usage={usage} />
          <PaymentsCard subscriptions={subscriptions} payments={payments} />
          <HistoryCard companyId={id} />
        </div>
        <div className="flex flex-col gap-4">
          <UsersCard companyId={id} members={members} brands={brands} />
          <BrandsCard companyId={id} brands={brands} />
          <AgentAskCard companyId={id} brands={brands} />
          <LibraryAdminCard companyId={id} brands={brands} />
          <ProfileCard company={company} />
          <VoiceKeyCard companyId={company.id} />
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>{t("admin.posts.title")}</CardTitle>
          <CardDescription>{t("admin.posts.hint")}</CardDescription>
        </CardHeader>
        <CardContent>
          {posts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("admin.posts.none")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("admin.posts.post")}</TableHead>
                  <TableHead>{t("admin.posts.format")}</TableHead>
                  <TableHead>{t("admin.posts.status")}</TableHead>
                  <TableHead>{t("admin.posts.updated")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {posts.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell dir="auto" className="max-w-xs truncate">
                      {p.title || "—"}
                      {p.brand_name && <span className="text-xs text-muted-foreground"> · {p.brand_name}</span>}
                    </TableCell>
                    <TableCell>{p.post_format ? t(`admin.format.${p.post_format}` as MessageKey) : "—"}</TableCell>
                    <TableCell>
                      <StatusBadge status={p.status} />
                    </TableCell>
                    <TableCell>{formatDate(p.updated_at, locale)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export function AdminCompanyPage() {
  const { id } = useParams();
  return <AdminOnly>{id && <CompanyView id={id} />}</AdminOnly>;
}

/** Whether the company gave an ElevenLabs key (P8-T16); the key itself is never shown. */
function VoiceKeyCard({ companyId }: { companyId: string }) {
  const { t } = useI18n();
  const status = useSecretStatus(companyId, true);
  const key = status.data?.find((s) => s.kind === "elevenlabs");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4" />
          {t("admin.voice.title")}
        </CardTitle>
        <CardDescription>{t("admin.voice.later")}</CardDescription>
      </CardHeader>
      <CardContent>
        {key ? (
          <Badge variant="success">{t("setup.voice.set", { hint: key.hint })}</Badge>
        ) : (
          <Badge variant="outline">{t("admin.voice.notSet")}</Badge>
        )}
      </CardContent>
    </Card>
  );
}
