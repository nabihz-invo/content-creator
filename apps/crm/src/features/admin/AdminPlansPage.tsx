import { Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { NativeSelect } from "@/components/ui/native-select";
import { adminRpc, FORMATS, useAdminAction, usePlans, type Plan } from "./admin-api";
import { AdminOnly, formatMoney } from "./parts";

type Draft = {
  id?: string;
  code: string;
  name: string;
  description: string;
  price: string;
  currency: string;
  unlimited: boolean;
  quotas: Record<string, string>;
  revision_rounds: string;
  max_seats: string;
  max_brands: string;
  storage_mb: string;
  active: boolean;
  social_analysis: Plan["social_analysis"];
};

const blank: Draft = {
  code: "",
  name: "",
  description: "",
  price: "0",
  currency: "USD",
  unlimited: false,
  quotas: {},
  revision_rounds: "3",
  max_seats: "3",
  max_brands: "1",
  storage_mb: "2048",
  active: true,
  social_analysis: "monthly",
};

function toDraft(p: Plan): Draft {
  const s = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    description: p.description ?? "",
    price: String(p.price),
    currency: p.currency,
    unlimited: p.unlimited,
    quotas: Object.fromEntries(Object.entries(p.quotas ?? {}).map(([k, v]) => [k, String(v)])),
    revision_rounds: String(p.revision_rounds),
    max_seats: s(p.max_seats),
    max_brands: s(p.max_brands),
    storage_mb: s(p.storage_mb),
    active: p.active,
    social_analysis: p.social_analysis ?? "monthly",
  };
}

function toPayload(d: Draft) {
  // Empty limits are left out, so the database keeps its default (new plan) or the current value.
  const n = (k: string, v: string) => (v.trim() === "" ? {} : { [k]: Number(v) });
  const quotas = Object.fromEntries(
    Object.entries(d.quotas)
      .filter(([, v]) => v.trim() !== "" && Number(v) > 0)
      .map(([k, v]) => [k, Number(v)]),
  );
  return {
    ...(d.id ? { id: d.id } : {}),
    code: d.code.trim(),
    name: d.name.trim(),
    description: d.description.trim() || null,
    price: Number(d.price) || 0,
    currency: d.currency.trim().toUpperCase(),
    unlimited: d.unlimited,
    quotas,
    revision_rounds: Number(d.revision_rounds) || 0,
    ...n("max_seats", d.max_seats),
    ...n("max_brands", d.max_brands),
    ...n("storage_mb", d.storage_mb),
    active: d.active,
    social_analysis: d.social_analysis,
  };
}

function PlanDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { t } = useI18n();
  const [d, setD] = useState(draft);
  const save = useAdminAction(adminRpc.savePlan);
  const text = (k: "code" | "name" | "price" | "currency" | "revision_rounds" | "max_seats" | "max_brands" | "storage_mb", label: string, num = false) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`pd-${k}`}>{label}</Label>
      <Input
        id={`pd-${k}`}
        type={num ? "number" : "text"}
        min={num ? 0 : undefined}
        dir={k === "name" ? "auto" : "ltr"}
        disabled={k === "code" && !!d.id}
        value={d[k]}
        onChange={(e) => setD({ ...d, [k]: e.target.value })}
      />
    </div>
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate(toPayload(d), {
      onSuccess: () => {
        toast.success(t("common.saved"));
        onClose();
      },
      onError: (e) => toast.error(e.message),
    });
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{d.id ? t("admin.plans.edit") : t("admin.plans.new")}</DialogTitle>
            <DialogDescription>{t("admin.plans.editHint")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("name", t("admin.plans.name"))}
            {text("code", t("admin.plans.code"))}
            {text("price", t("admin.plans.price"), true)}
            {text("currency", t("admin.payments.currency"))}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pd-desc">{t("admin.plans.description")}</Label>
            <Textarea
              id="pd-desc"
              dir="auto"
              rows={2}
              value={d.description}
              onChange={(e) => setD({ ...d, description: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="pd-unl"
              checked={d.unlimited}
              onCheckedChange={(v) => setD({ ...d, unlimited: v === true })}
            />
            <Label htmlFor="pd-unl">{t("admin.plans.unlimited")}</Label>
          </div>
          {!d.unlimited && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t("admin.plans.quotas")}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {FORMATS.map((f) => (
                  <div key={f} className="flex flex-col gap-1">
                    <Label htmlFor={`pd-q-${f}`} className="text-xs">
                      {t(`admin.format.${f}` as MessageKey)}
                    </Label>
                    <Input
                      id={`pd-q-${f}`}
                      type="number"
                      min={0}
                      dir="ltr"
                      value={d.quotas[f] ?? ""}
                      onChange={(e) => setD({ ...d, quotas: { ...d.quotas, [f]: e.target.value } })}
                    />
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t("admin.plans.quotasHint")}</p>
            </fieldset>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {text("revision_rounds", t("admin.plans.revisions"), true)}
            {text("max_seats", t("admin.plans.seats"), true)}
            {text("max_brands", t("admin.plans.brands"), true)}
            {text("storage_mb", t("admin.plans.storage"), true)}
            <div className="flex flex-col gap-2">
              <Label htmlFor="pd-social">{t("admin.plans.social")}</Label>
              <NativeSelect
                id="pd-social"
                value={d.social_analysis}
                onChange={(e) => setD({ ...d, social_analysis: e.target.value as Draft["social_analysis"] })}
              >
                {(["none", "once", "monthly", "monthly_competitors"] as const).map((r) => (
                  <option key={r} value={r}>
                    {t(`admin.plans.social.${r}`)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="pd-act" checked={d.active} onCheckedChange={(v) => setD({ ...d, active: v === true })} />
            <Label htmlFor="pd-act">{t("admin.plans.active")}</Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!d.name.trim() || !d.code.trim() || save.isPending}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Plans() {
  const { t, locale } = useI18n();
  const plans = usePlans();
  const [editing, setEditing] = useState<Draft | null>(null);
  return (
    <>
      <PageHeader
        title={t("admin.plans.title")}
        subtitle={t("admin.plans.subtitle")}
        actions={
          <Button onClick={() => setEditing(blank)}>
            <Plus />
            {t("admin.plans.new")}
          </Button>
        }
      />
      {editing && <PlanDialog draft={editing} onClose={() => setEditing(null)} />}
      {plans.isError ? (
        <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />
      ) : plans.isLoading ? (
        <ListSkeleton rows={3} />
      ) : !plans.data?.length ? (
        <EmptyState message={t("admin.plans.empty")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("admin.plans.name")}</TableHead>
              <TableHead>{t("admin.plans.price")}</TableHead>
              <TableHead>{t("admin.plans.quotas")}</TableHead>
              <TableHead>{t("admin.plans.limits")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.data.map((p) => (
              <TableRow key={p.id} className={p.active ? "" : "opacity-60"}>
                <TableCell>
                  <div className="font-medium" dir="auto">
                    {p.name}
                  </div>
                  <div className="text-xs text-muted-foreground" dir="ltr">
                    {p.code}
                  </div>
                  {!p.active && <Badge variant="outline">{t("admin.plans.inactive")}</Badge>}
                </TableCell>
                <TableCell>{formatMoney(p.price, p.currency, locale)}</TableCell>
                <TableCell>
                  {p.unlimited
                    ? t("admin.plans.unlimited")
                    : FORMATS.filter((f) => p.quotas?.[f])
                        .map((f) => `${p.quotas[f]} ${t(`admin.format.${f}` as MessageKey)}`)
                        .join(" · ") || "—"}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {t("admin.plans.limitsLine", {
                    rev: p.revision_rounds,
                    seats: p.max_seats ?? "—",
                    brands: p.max_brands ?? "—",
                  })}
                </TableCell>
                <TableCell>
                  <Button variant="ghost" size="icon" aria-label={t("common.edit")} onClick={() => setEditing(toDraft(p))}>
                    <Pencil />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

export function AdminPlansPage() {
  return (
    <AdminOnly>
      <Plans />
    </AdminOnly>
  );
}
