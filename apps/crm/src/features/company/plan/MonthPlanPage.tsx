import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clapperboard,
  GalleryHorizontalEnd,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Send,
  Smartphone,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";
import { useCompanyBrands } from "../setup/setup-data";
import { UsageCard } from "../UsageCard";
import {
  filterMonths,
  type ItemStatus,
  type MonthPlan,
  type PlanFormat,
  type PlanItem,
  useMonthPlans,
  usePlanBusy,
} from "./plan-data";

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const key of ["month-plans", "month-plan-busy", "company-posts"])
      void qc.invalidateQueries({ queryKey: [key] });
  };
}

async function call(fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}

const FORMATS: PlanFormat[] = ["image", "carousel", "reel", "story"];
const STATUSES: ItemStatus[] = ["pending", "change_requested", "approved", "declined"];
const FORMAT_ICON: Record<PlanFormat, LucideIcon> = {
  image: ImageIcon,
  carousel: GalleryHorizontalEnd,
  reel: Clapperboard,
  story: Smartphone,
};
const STATUS_DOT: Record<ItemStatus, string> = {
  pending: "bg-warning",
  change_requested: "bg-destructive",
  approved: "bg-success",
  declined: "bg-muted-foreground/60",
};

type Filters = { format: PlanFormat | "all"; status: ItemStatus | "all" };

/** A row of pill buttons, one pressed; counts shown beside each label. */
function FilterChips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string; count?: number; dot?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="w-full text-[11px] text-muted-foreground sm:w-16">{label}</span>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          disabled={o.count === 0 && value !== o.id}
          className={cn(
            "flex items-center gap-1.5 rounded-full border border-input bg-[var(--field)] px-3 py-1.5 text-xs transition-[background,color,box-shadow] hover:bg-[color-mix(in_srgb,var(--card)_75%,transparent)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40",
            "aria-pressed:border-transparent aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:shadow-[0_4px_10px_-5px_var(--glass-shadow)]",
          )}
        >
          {o.dot && <span className={cn("size-1.5 rounded-full", o.dot)} aria-hidden="true" />}
          {o.label}
          {o.count !== undefined && <span className="num opacity-60">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Month plan (P8-T32, cards and filters P8-T37): ask AIPHIN for a brand's plan for a month, then
 * approve it whole or post by post, decline posts or ask for changes (a new version follows).
 * Approved posts become ideas. Posts are cards, filtered by month, type and status.
 */
export function MonthPlanPage() {
  const { t, locale } = useI18n();
  const { workspaceId } = useWorkspace();
  const brands = useCompanyBrands(workspaceId);
  const months = filterMonths();
  const thisMonth = months[2]!;
  const [brandPick, setBrandPick] = useState<string>();
  const [month, setMonth] = useState(thisMonth);
  const [filters, setFilters] = useState<Filters>({ format: "all", status: "all" });
  if (brands.isLoading) return <ListSkeleton rows={4} />;
  if (brands.isError) return <ErrorState error={brands.error} />;
  const list = brands.data ?? [];
  const brandId = brandPick ?? list[0]?.id;
  const monthName = (m: string) =>
    new Date(m + "T00:00:00").toLocaleDateString(locale === "ar" ? "ar" : "en", {
      month: "short",
      year: "numeric",
    });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t("plan.title")} subtitle={t("plan.subtitle")} />
      <UsageCard workspaceId={workspaceId} blockOnly />
      {list.length > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <Label htmlFor="plan-brand">{t("social.brand")}</Label>
          <NativeSelect
            id="plan-brand"
            value={brandId}
            onChange={(e) => setBrandPick(e.target.value)}
            className="w-48"
          >
            {list.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <FilterChips
        label={t("plan.filter.month")}
        value={month}
        onChange={setMonth}
        options={months.map((m) => ({ id: m, label: monthName(m) }))}
      />
      {!brandId ? (
        <p className="text-sm text-muted-foreground">{t("social.noBrand")}</p>
      ) : (
        <BrandMonth
          key={brandId + month}
          brandId={brandId}
          month={month}
          past={month < thisMonth}
          filters={filters}
          setFilters={setFilters}
        />
      )}
    </div>
  );
}

function BrandMonth({
  brandId,
  month,
  past,
  filters,
  setFilters,
}: {
  brandId: string;
  month: string;
  past: boolean;
  filters: Filters;
  setFilters: (f: Filters) => void;
}) {
  const { t } = useI18n();
  const plans = useMonthPlans(brandId, month);
  const busy = usePlanBusy(brandId, month);
  const [versionPick, setVersionPick] = useState<string>();
  if (plans.isLoading) return <ListSkeleton rows={4} />;
  if (plans.isError) return <ErrorState error={plans.error} />;
  const list = plans.data ?? [];
  const shown = list.find((p) => p.id === versionPick) ?? list[0];
  const current = list[0];
  const canAsk = !past && !busy.data && (!current || current.status === "changes_requested");

  return (
    <>
      {busy.data && (
        <p className="glass-panel rounded-[14px] p-3 text-sm" aria-live="polite">
          {t(current ? "plan.busyNext" : "plan.busy")}
        </p>
      )}
      {past && !shown && <EmptyState message={t("plan.past")} />}
      {canAsk && <AskCard brandId={brandId} month={month} />}
      {shown && (
        <>
          {list.length > 1 && (
            <div className="flex items-center gap-2">
              <Label htmlFor="plan-version">{t("plan.version")}</Label>
              <NativeSelect
                id="plan-version"
                value={shown.id}
                onChange={(e) => setVersionPick(e.target.value)}
                className="w-40"
              >
                {list.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t("plan.versionN", { n: p.version })}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          <PlanView plan={shown} filters={filters} setFilters={setFilters} />
        </>
      )}
    </>
  );
}

function AskCard({ brandId, month }: { brandId: string; month: string }) {
  const { t, locale } = useI18n();
  const { workspaceId, can } = useWorkspace();
  const refresh = useRefresh();
  const [note, setNote] = useState("");
  const ask = useMutation({
    mutationFn: () =>
      call("agent_request_create", {
        p_workspace_id: workspaceId!,
        p_kind: "make_month_plan",
        p_payload: { month, note: note.trim() },
        p_brand_id: brandId,
      }),
    onSuccess: () => {
      setNote("");
      toast.success(t("plan.ask.sent"));
      refresh();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <Card data-testid="plan-ask">
      <CardHeader>
        <CardTitle>{t("plan.ask.title")}</CardTitle>
        <CardDescription>{t("plan.ask.description")}</CardDescription>
      </CardHeader>
      {can("edit") && (
        <CardContent className="flex flex-col gap-3">
          <Label htmlFor="plan-note">{t("plan.ask.note")}</Label>
          <Textarea
            id="plan-note"
            value={note}
            maxLength={4000}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("plan.ask.notePlaceholder")}
            dir="auto"
          />
          <Button className="w-fit" onClick={() => ask.mutate()} disabled={ask.isPending}>
            {ask.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {t("plan.ask.button")}
          </Button>
        </CardContent>
      )}
    </Card>
  );
}

function PlanView({
  plan,
  filters,
  setFilters,
}: {
  plan: MonthPlan;
  filters: Filters;
  setFilters: (f: Filters) => void;
}) {
  const { t, locale } = useI18n();
  const { can } = useWorkspace();
  const refresh = useRefresh();
  const [comment, setComment] = useState("");
  const open = plan.status === "in_review" && can("edit");
  const review = useMutation({
    mutationFn: (decision: "approve" | "request_changes") =>
      call("month_plan_review", {
        p_plan_id: plan.id,
        p_decision: decision,
        p_comment: comment.trim() || null,
      }),
    onSuccess: (_d, decision) => {
      setComment("");
      toast.success(t(decision === "approve" ? "plan.approved" : "plan.changesSent"));
      refresh();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const items = plan.month_plan_items;
  const pending = items.filter((i) => i.status === "pending").length;
  // Counts for one filter follow the other filter, so every number matches what a click shows.
  const byStatus = items.filter((i) => filters.status === "all" || i.status === filters.status);
  const byFormat = items.filter((i) => filters.format === "all" || i.format === filters.format);
  const visible = byStatus.filter((i) => filters.format === "all" || i.format === filters.format);

  return (
    <>
      <Card data-testid="plan-view">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{t("plan.versionN", { n: plan.version })}</CardTitle>
            <Badge variant={plan.status === "approved" ? "default" : "outline"}>
              {t(`plan.status.${plan.status}` as MessageKey)}
            </Badge>
          </div>
          {plan.summary && (
            <CardDescription className="whitespace-pre-wrap" dir="auto">
              {plan.summary}
            </CardDescription>
          )}
        </CardHeader>
        {(plan.change_comment || open) && (
          <CardContent className="flex flex-col gap-4">
            {plan.change_comment && (
              <p className="text-sm" dir="auto">
                <span className="font-medium">{t("plan.yourComment")}: </span>
                {plan.change_comment}
              </p>
            )}
            {open && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="plan-comment">{t("plan.comment")}</Label>
                <Textarea
                  id="plan-comment"
                  value={comment}
                  maxLength={4000}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t("plan.commentPlaceholder")}
                  dir="auto"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => review.mutate("approve")}
                    disabled={review.isPending || pending === 0}
                  >
                    <Check />
                    {t("plan.approveAll", { n: pending })}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => review.mutate("request_changes")}
                    disabled={review.isPending}
                  >
                    <MessageSquare />
                    {t("plan.requestChanges")}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t("plan.capHint")}</p>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      <div className="flex flex-col gap-3">
        <FilterChips<Filters["format"]>
          label={t("plan.filter.type")}
          value={filters.format}
          onChange={(format) => setFilters({ ...filters, format })}
          options={[
            { id: "all", label: t("plan.filter.all"), count: byStatus.length },
            ...FORMATS.map((f) => ({
              id: f,
              label: t(`plan.format.${f}`),
              count: byStatus.filter((i) => i.format === f).length,
            })),
          ]}
        />
        <FilterChips<Filters["status"]>
          label={t("plan.filter.status")}
          value={filters.status}
          onChange={(status) => setFilters({ ...filters, status })}
          options={[
            { id: "all", label: t("plan.filter.all"), count: byFormat.length },
            ...STATUSES.map((s) => ({
              id: s,
              label: t(`plan.item.${s}`),
              dot: STATUS_DOT[s],
              count: byFormat.filter((i) => i.status === s).length,
            })),
          ]}
        />
        <p className="num text-xs text-muted-foreground" aria-live="polite">
          {t("plan.filter.shown", { n: visible.length, total: items.length })}
        </p>
      </div>

      {visible.length ? (
        <ol className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4 4xl:grid-cols-5">
          {visible.map((i, k) => (
            <ItemCard key={i.id} item={i} open={open} index={k} />
          ))}
        </ol>
      ) : (
        <EmptyState
          message={items.length ? t("plan.filter.empty") : t("plan.noPlan")}
          action={
            items.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFilters({ format: "all", status: "all" })}
              >
                {t("plan.filter.clear")}
              </Button>
            )
          }
        />
      )}
    </>
  );
}

function ItemCard({ item, open, index }: { item: PlanItem; open: boolean; index: number }) {
  const { t, locale } = useI18n();
  const refresh = useRefresh();
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (decision: "approve" | "decline" | "change") =>
      call("month_plan_item_review", {
        p_item_id: item.id,
        p_decision: decision,
        p_comment: note.trim() || null,
      }),
    onSuccess: () => {
      setChanging(false);
      setNote("");
      refresh();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const loc = locale === "ar" ? "ar" : "en";
  const d = new Date(item.post_date + "T00:00:00");
  const day = d.toLocaleDateString(loc, { day: "numeric" });
  const weekday = d.toLocaleDateString(loc, { weekday: "long" });
  const monthShort = d.toLocaleDateString(loc, { month: "short" });
  const lang = item.language ? t(`plan.lang.${item.language}` as MessageKey) : t("plan.lang.both");
  const editable = open && item.status !== "approved";
  const FormatIcon = FORMAT_ICON[item.format] ?? ImageIcon;

  return (
    <li
      className={cn(
        "glass-panel flex flex-col gap-3 rounded-[18px] p-4 sm:p-5",
        item.status === "declined" && "opacity-70",
      )}
      style={{ "--i": index } as CSSProperties}
      data-testid="plan-item"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-[12px] bg-[var(--field)] leading-none shadow-[inset_0_0_0_1px_var(--line)]">
          <span className="num text-lg font-medium">{day}</span>
          <span className="mt-0.5 text-[10px] text-muted-foreground">{monthShort}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-[13px] font-medium">
            <FormatIcon className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            {t(`plan.format.${item.format}` as MessageKey)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {weekday} · {lang}
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--field)] px-2.5 py-1 text-[11px] shadow-[inset_0_0_0_1px_var(--line)]">
          <span
            className={cn("size-1.5 rounded-full", STATUS_DOT[item.status])}
            aria-hidden="true"
          />
          {t(`plan.item.${item.status}` as MessageKey)}
        </span>
      </div>

      <h3 className="text-[15px] leading-snug font-medium" dir="auto">
        {item.topic}
      </h3>
      <p className="text-sm text-foreground/80" dir="auto">
        {item.key_message}
      </p>
      {item.notes && (
        <p className="text-xs text-muted-foreground" dir="auto">
          {item.notes}
        </p>
      )}
      {item.assets.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t pt-3 text-xs text-muted-foreground">
          {item.assets.map((a, k) => (
            <li key={k} className="flex flex-wrap items-center gap-1">
              <Badge variant="outline" className="text-[10px]">
                {t(`plan.asset.${a.kind}` as MessageKey)}
              </Badge>
              {a.reuse && (
                <Badge variant="secondary" className="text-[10px]">
                  {t("plan.asset.reused")}
                </Badge>
              )}
              <span dir="auto">{a.shows}</span>
            </li>
          ))}
        </ul>
      )}
      {item.comment && (
        <p className="rounded-[10px] bg-[var(--field)] p-2 text-xs" dir="auto">
          <span className="font-medium">{t("plan.yourComment")}: </span>
          {item.comment}
        </p>
      )}

      {(item.project_id || editable) && (
        <div className="mt-auto flex flex-col gap-2 pt-1">
          {item.project_id && (
            <Link
              to={`/posts/${item.project_id}`}
              className="w-fit text-sm text-primary hover:underline"
            >
              {t("plan.openIdea")}
            </Link>
          )}
          {editable && (
            <>
              {changing && (
                <Textarea
                  value={note}
                  maxLength={2000}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t("plan.changePlaceholder")}
                  aria-label={t("plan.changePlaceholder")}
                  dir="auto"
                />
              )}
              <div className="flex flex-wrap gap-2">
                {!changing && item.status !== "declined" && (
                  <Button
                    size="sm"
                    onClick={() => decide.mutate("approve")}
                    disabled={decide.isPending}
                  >
                    <Check />
                    {t("plan.item.approve")}
                  </Button>
                )}
                {changing ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => decide.mutate("change")}
                    disabled={decide.isPending || !note.trim()}
                  >
                    <Send />
                    {t("plan.item.sendChange")}
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setChanging(true)}>
                    <MessageSquare />
                    {t("plan.item.change")}
                  </Button>
                )}
                {!changing && item.status !== "declined" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => decide.mutate("decline")}
                    disabled={decide.isPending}
                  >
                    <X />
                    {t("plan.item.decline")}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}
