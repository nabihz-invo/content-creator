import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MessageSquare, Send, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { supabase } from "@/lib/supabase";
import { useWorkspace } from "@/lib/workspace";
import { useCompanyBrands } from "../setup/setup-data";
import { UsageCard } from "../UsageCard";
import { type MonthPlan, type PlanItem, planMonths, useMonthPlans, usePlanBusy } from "./plan-data";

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

/**
 * Month plan (P8-T32): ask AIPHIN for a brand's plan for a month, then approve it whole or post by
 * post, decline posts or ask for changes (a new version follows). Approved posts become ideas.
 */
export function MonthPlanPage() {
  const { t, locale } = useI18n();
  const { workspaceId } = useWorkspace();
  const brands = useCompanyBrands(workspaceId);
  const months = planMonths();
  const [brandPick, setBrandPick] = useState<string>();
  const [month, setMonth] = useState(months[0]!);
  if (brands.isLoading) return <ListSkeleton rows={4} />;
  if (brands.isError) return <ErrorState error={brands.error} />;
  const list = brands.data ?? [];
  const brandId = brandPick ?? list[0]?.id;
  const monthName = (m: string) =>
    new Date(m + "T00:00:00").toLocaleDateString(locale === "ar" ? "ar" : "en", {
      month: "long",
      year: "numeric",
    });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t("plan.title")} subtitle={t("plan.subtitle")} />
      <UsageCard workspaceId={workspaceId} blockOnly />
      <div className="flex flex-wrap items-center gap-3">
        {list.length > 1 && (
          <>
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
          </>
        )}
        <Label htmlFor="plan-month">{t("plan.month")}</Label>
        <NativeSelect
          id="plan-month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="w-48"
        >
          {months.map((m) => (
            <option key={m} value={m}>
              {monthName(m)}
            </option>
          ))}
        </NativeSelect>
      </div>
      {!brandId ? (
        <p className="text-sm text-muted-foreground">{t("social.noBrand")}</p>
      ) : (
        <BrandMonth key={brandId + month} brandId={brandId} month={month} />
      )}
    </div>
  );
}

function BrandMonth({ brandId, month }: { brandId: string; month: string }) {
  const { t } = useI18n();
  const plans = useMonthPlans(brandId, month);
  const busy = usePlanBusy(brandId, month);
  const [versionPick, setVersionPick] = useState<string>();
  if (plans.isLoading) return <ListSkeleton rows={4} />;
  if (plans.isError) return <ErrorState error={plans.error} />;
  const list = plans.data ?? [];
  const shown = list.find((p) => p.id === versionPick) ?? list[0];
  const current = list[0];
  const canAsk = !busy.data && (!current || current.status === "changes_requested");

  return (
    <>
      {busy.data && (
        <p className="rounded-lg border bg-muted/40 p-3 text-sm" aria-live="polite">
          {t(current ? "plan.busyNext" : "plan.busy")}
        </p>
      )}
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
          <PlanView plan={shown} />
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

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  approved: "default",
  pending: "outline",
  declined: "secondary",
  change_requested: "destructive",
};

function PlanView({ plan }: { plan: MonthPlan }) {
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
  const pending = plan.month_plan_items.filter((i) => i.status === "pending").length;

  return (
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
      <CardContent className="flex flex-col gap-4">
        {plan.change_comment && (
          <p className="text-sm" dir="auto">
            <span className="font-medium">{t("plan.yourComment")}: </span>
            {plan.change_comment}
          </p>
        )}
        <ol className="flex flex-col gap-3">
          {plan.month_plan_items.map((i) => (
            <ItemRow key={i.id} item={i} open={open} />
          ))}
        </ol>
        {open && (
          <div className="flex flex-col gap-2 border-t pt-4">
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
    </Card>
  );
}

function ItemRow({ item, open }: { item: PlanItem; open: boolean }) {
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
  const date = new Date(item.post_date + "T00:00:00").toLocaleDateString(
    locale === "ar" ? "ar" : "en",
    { weekday: "short", day: "numeric", month: "short" },
  );
  const lang = item.language ? t(`plan.lang.${item.language}` as MessageKey) : t("plan.lang.both");
  const editable = open && item.status !== "approved";

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3" data-testid="plan-item">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">
          <bdi>{date}</bdi>
        </span>
        <Badge variant="secondary">{t(`plan.format.${item.format}` as MessageKey)}</Badge>
        <Badge variant="outline">{lang}</Badge>
        <Badge variant={STATUS_VARIANT[item.status]} className="ms-auto">
          {t(`plan.item.${item.status}` as MessageKey)}
        </Badge>
      </div>
      <div className="font-medium" dir="auto">
        {item.topic}
      </div>
      <p className="text-sm" dir="auto">
        {item.key_message}
      </p>
      {item.notes && (
        <p className="text-sm text-muted-foreground" dir="auto">
          {item.notes}
        </p>
      )}
      {item.assets.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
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
        <p className="text-xs" dir="auto">
          <span className="font-medium">{t("plan.yourComment")}: </span>
          {item.comment}
        </p>
      )}
      {item.project_id && (
        <Link
          to={`/posts/${item.project_id}`}
          className="w-fit text-sm text-primary hover:underline"
        >
          {t("plan.openIdea")}
        </Link>
      )}
      {editable && (
        <div className="flex flex-col gap-2">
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
        </div>
      )}
    </li>
  );
}
