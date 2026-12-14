import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Clock, MessageSquareWarning, X } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import type { Script } from "@cc/shared";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatDateTime, textDir } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useImportedMedia, useScripts } from "@/lib/queries";
import { useWorkspace } from "@/lib/workspace";
import { HtmlPage, isHtml, isStored } from "@/features/projects/HtmlPage";
import { ScriptView } from "@/features/projects/script/ScriptView";
import { STATE_BADGE } from "./CompanyPostsPage";
import { type PostReview, useCompanyPost, usePostReviews } from "./queries";
import { PostVisuals } from "./library/LibraryPage";
import { StepTracker } from "./StepTracker";
import {
  allowedDecisions,
  type CompanyPost,
  type Decision,
  type DecisionStep,
  isDecisionStep,
  plainTitle,
  statusKey,
  usesRevision,
} from "./steps";

/** One post: where it is, what to look at, and the company's decision when it's their turn (P8-T15). */
export function CompanyPostPage() {
  const { id } = useParams();
  const { t, dir } = useI18n();
  const post = useCompanyPost(id);
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;

  if (post.isLoading) return <ListSkeleton rows={4} />;
  if (post.isError) return <ErrorState error={post.error} onRetry={() => void post.refetch()} />;
  if (!post.data) return <EmptyState message={t("company.post.notFound")} />;
  const p = post.data;

  return (
    <div className="flex flex-col gap-5">
      <Link
        to="/"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <Back className="size-4" />
        {t("company.posts.title")}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold leading-snug" dir="auto">
          {plainTitle(p.title)}
        </h1>
        {p.brands?.name && <div className="text-sm text-muted-foreground">{p.brands.name}</div>}
      </div>
      <StepTracker step={p.post_step} state={p.post_step_state} />
      <StatusCard post={p} />
      <StepContent post={p} />
      <PostVisuals projectId={p.id} />
      <History projectId={p.id} />
    </div>
  );
}

function StatusCard({ post }: { post: CompanyPost }) {
  const { t } = useI18n();
  const { role } = useWorkspace();
  const decisions =
    post.post_step_state === "your_turn" ? allowedDecisions(role, post.post_step) : [];
  const [dialog, setDialog] = useState<Decision | null>(null);
  const step = post.post_step;
  const showExpect = isDecisionStep(step) && post.post_step_state !== "stopped";

  return (
    <Card data-testid="status-card">
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={STATE_BADGE[post.post_step_state]}>
            {t(`company.group.${post.post_step_state}`)}
          </Badge>
          <span className="font-medium">{t(statusKey(step, post.post_step_state))}</span>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          {showExpect && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-4" />
              {t(`company.expect.${step}`)}
            </span>
          )}
          {post.post_step !== "cancelled" && (
            <span data-testid="revisions-left">
              {t("company.revisionsLeft", { n: post.post_revisions_left })}
            </span>
          )}
        </div>
        {post.post_step_state === "your_turn" && isDecisionStep(step) && (
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {decisions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("company.decide.viewOnly")}</p>
            ) : (
              <>
                {decisions.includes("approved") && (
                  <Button size="sm" onClick={() => setDialog("approved")}>
                    <Check />
                    {t(`company.decide.approve.${step}`)}
                  </Button>
                )}
                {decisions.includes("changes_requested") && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDialog("changes_requested")}
                    disabled={usesRevision(step) && post.post_revisions_left === 0}
                  >
                    <MessageSquareWarning />
                    {t("company.decide.changes")}
                  </Button>
                )}
                {decisions.includes("declined") && (
                  <Button size="sm" variant="ghost" onClick={() => setDialog("declined")}>
                    <X />
                    {t("company.decide.decline")}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
      {dialog && isDecisionStep(step) && (
        <DecisionDialog post={post} step={step} decision={dialog} onClose={() => setDialog(null)} />
      )}
    </Card>
  );
}

function DecisionDialog({
  post,
  step,
  decision,
  onClose,
}: {
  post: CompanyPost;
  step: DecisionStep;
  decision: Decision;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const needsComment = decision === "changes_requested";
  const send = useMutation({
    mutationFn: () => api.stepReview(post.id, step, decision, comment.trim() || undefined),
    onSuccess: () => {
      toast.success(t(`company.decided.${decision}`));
      for (const key of [
        "company-post",
        "company-posts",
        "post-reviews",
        "scripts",
        "imported-media",
      ])
        void qc.invalidateQueries({ queryKey: [key] });
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`company.dialog.${decision}.title`)}</DialogTitle>
          <DialogDescription>
            {decision === "approved"
              ? t(`company.dialog.approved.${step}`)
              : decision === "changes_requested" && usesRevision(step)
                ? t("company.dialog.changes_requested.uses", { n: post.post_revisions_left })
                : t(`company.dialog.${decision}.body`)}
          </DialogDescription>
        </DialogHeader>
        {decision !== "approved" && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="step-comment">
              {t(needsComment ? "company.dialog.whatToChange" : "company.dialog.reason")}
            </Label>
            <Textarea
              id="step-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={4}
              maxLength={4000}
              dir="auto"
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant={decision === "declined" ? "destructive" : "default"}
            onClick={() => send.mutate()}
            disabled={send.isPending || (needsComment && comment.trim().length < 3)}
          >
            {t(`company.dialog.${decision}.confirm`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What there is to look at on the current step. Technical stages stay hidden behind the Plan. */
function StepContent({ post }: { post: CompanyPost }) {
  const { t } = useI18n();
  const step = post.post_step;
  const showIdea = step === "idea" || step === "cancelled";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {t(`company.content.${step === "cancelled" ? "idea" : step}`)}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {showIdea && (
          <p className="whitespace-pre-wrap text-sm" dir={textDir(post.original_idea)}>
            {post.original_idea}
          </p>
        )}
        {step === "plan" && <PlanSummary post={post} />}
        {step === "visuals" && (
          <p className="text-sm text-muted-foreground">{t("company.content.visualsSoon")}</p>
        )}
        {(step === "post" || step === "ready") && <PostFiles projectId={post.id} />}
      </CardContent>
    </Card>
  );
}

function PlanSummary({ post }: { post: CompanyPost }) {
  const { t } = useI18n();
  const scripts = useScripts(post.id);
  const latest = (scripts.data ?? []).find(
    (s) => s.status === "in_review" || s.status === "approved",
  );
  if (scripts.isLoading) return <ListSkeleton rows={2} />;
  if (!latest || post.post_step_state !== "your_turn")
    return <p className="text-sm text-muted-foreground">{t("company.content.planWorking")}</p>;
  return <ScriptView script={latest.content as Script} />;
}

function PostFiles({ projectId }: { projectId: string }) {
  const { t, locale } = useI18n();
  const media = useImportedMedia(projectId);
  // Only pages that are stored can be shown (a released file has no page left).
  const pages = (media.data ?? []).filter((m) => isHtml(m) && isStored(m));
  const langs = [...new Set(pages.map((m) => m.language))];
  const [pick, setPick] = useState<string | null>(null);
  const lang = pick ?? (langs.includes(locale) ? locale : (langs[0] ?? null));
  if (media.isLoading) return <ListSkeleton rows={2} />;
  if (!pages.length)
    return <p className="text-sm text-muted-foreground">{t("company.content.noFiles")}</p>;
  const shown = pages.filter((m) => m.language === lang);
  return (
    <div className="flex flex-col gap-3">
      {langs.length > 1 && (
        <div className="flex gap-1" role="tablist">
          {langs.map((l) => (
            <Button
              key={l ?? "all"}
              size="sm"
              role="tab"
              aria-selected={l === lang}
              variant={l === lang ? "secondary" : "ghost"}
              onClick={() => setPick(l)}
            >
              {l ? t(`imported.lang.${l}`) : t("finished.allLanguages")}
            </Button>
          ))}
        </div>
      )}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {shown.map((f) => (
          <div
            key={f.id}
            className="w-64 shrink-0 overflow-hidden rounded-lg border bg-muted"
            style={f.width && f.height ? { aspectRatio: `${f.width} / ${f.height}` } : undefined}
          >
            <HtmlPage row={f} fill />
          </div>
        ))}
      </div>
    </div>
  );
}

function History({ projectId }: { projectId: string }) {
  const { t, locale } = useI18n();
  const reviews = usePostReviews(projectId);
  const list = reviews.data ?? [];
  if (!list.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{t("company.history")}</h2>
      <ul className="flex flex-col gap-2">
        {list.map((r: PostReview) => (
          <li key={r.id} className="rounded-lg border bg-card px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  r.decision === "approved"
                    ? "success"
                    : r.decision === "declined"
                      ? "outline"
                      : "warning"
                }
              >
                {t(`company.decided.${r.decision}`)}
              </Badge>
              <span className="text-muted-foreground">{t(`company.step.${r.step}`)}</span>
              <span className="ms-auto text-xs text-muted-foreground">
                {formatDateTime(r.created_at, locale)}
              </span>
            </div>
            {r.comment && (
              <p className="mt-1 whitespace-pre-wrap" dir="auto">
                {r.comment}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
