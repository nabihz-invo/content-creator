import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  MessageSquare,
  MessageSquareWarning,
  X,
} from "lucide-react";
import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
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
import { IdeaView } from "@/components/IdeaView";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useImportedMedia, useScripts } from "@/lib/queries";
import { useWorkspace } from "@/lib/workspace";
import type { ImportedMediaRow } from "@/types/db";
import { HtmlPage, isHtml, isReel, isStored, REEL_BAR } from "@/features/projects/HtmlPage";
import { ScriptView } from "@/features/projects/script/ScriptView";
import { STATE_BADGE } from "./CompanyPostsPage";
import { type PostReview, useCompanyPost, usePostReviews } from "./queries";
import { DeliveredPanel } from "./delivery/DeliveredPanel";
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

/**
 * Notes per slide (P8-T19): written under each page while it's the company's turn on the Post step,
 * then sent with "Request changes" as "Slide N (EN): …" lines (one revision for the whole round).
 */
type SlideNotes = { notes: Record<string, string>; setNote: (key: string, text: string) => void };
const SlideNotesContext = createContext<SlideNotes>({ notes: {}, setNote: () => {} });

/** "Slide 2 (EN): …" lines from the notes, in slide order. */
export function slideNoteLines(notes: Record<string, string>): string[] {
  return Object.entries(notes)
    .filter(([, v]) => v.trim())
    .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
    .map(([k, v]) => {
      const [lang, n] = k.split(":");
      return `Slide ${n}${lang && lang !== "all" ? ` (${lang.toUpperCase()})` : ""}: ${v.trim()}`;
    });
}

/** One post: where it is, what to look at, and the company's decision when it's their turn (P8-T15). */
export function CompanyPostPage() {
  const { id } = useParams();
  const { t, dir } = useI18n();
  const post = useCompanyPost(id);
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  const [notes, setNotes] = useState<Record<string, string>>({});
  const setNote = (key: string, text: string) => setNotes((n) => ({ ...n, [key]: text }));

  if (post.isLoading) return <ListSkeleton rows={4} />;
  if (post.isError) return <ErrorState error={post.error} onRetry={() => void post.refetch()} />;
  if (!post.data) return <EmptyState message={t("company.post.notFound")} />;
  const p = post.data;

  // Wide screens: the post fills the left side at screen height, and the name, steps, decision
  // buttons and history sit in a column beside it, so nothing needs scrolling to decide.
  // Narrow screens keep the stacked order: name and steps, the post, then the decision.
  return (
    <SlideNotesContext.Provider value={{ notes, setNote }}>
      <div className="flex flex-col gap-6">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-8">
          <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-1">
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
              {p.brands?.name && (
                <div className="text-sm text-muted-foreground">{p.brands.name}</div>
              )}
            </div>
            <StepTracker step={p.post_step} state={p.post_step_state} />
          </div>
          <div className="min-w-0 lg:col-start-1 lg:row-span-3 lg:row-start-1">
            <StepContent post={p} />
          </div>
          <div className="lg:col-start-2 lg:row-start-2">
            <StatusCard post={p} />
          </div>
          <div className="lg:col-start-2 lg:row-start-3">
            <History projectId={p.id} />
          </div>
        </div>
        <DeliveredPanel projectId={p.id} />
        <PostVisuals projectId={p.id} />
      </div>
    </SlideNotesContext.Provider>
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
      <CardContent className="flex flex-col items-center gap-3 text-center">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Badge variant={STATE_BADGE[post.post_step_state]}>
            {t(`company.group.${post.post_step_state}`)}
          </Badge>
          <span className="font-medium">{t(statusKey(step, post.post_step_state))}</span>
        </div>
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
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
          <div className="flex w-full flex-wrap justify-center gap-2 border-t pt-4">
            {decisions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("company.decide.viewOnly")}</p>
            ) : (
              <>
                {decisions.includes("approved") && (
                  <Button onClick={() => setDialog("approved")}>
                    <Check />
                    {t(`company.decide.approve.${step}`)}
                  </Button>
                )}
                {decisions.includes("changes_requested") && (
                  <Button
                    variant="outline"
                    onClick={() => setDialog("changes_requested")}
                    disabled={usesRevision(step) && post.post_revisions_left === 0}
                  >
                    <MessageSquareWarning />
                    {t("company.decide.changes")}
                  </Button>
                )}
                {decisions.includes("declined") && (
                  <Button variant="ghost" onClick={() => setDialog("declined")}>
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
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const { notes, setNote } = useContext(SlideNotesContext);
  const lines = decision === "changes_requested" && step === "post" ? slideNoteLines(notes) : [];
  const full = [comment.trim(), ...lines].filter(Boolean).join("\n");
  const needsComment = decision === "changes_requested";
  const send = useMutation({
    mutationFn: () => api.stepReview(post.id, step, decision, full || undefined),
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
      for (const k of Object.keys(notes)) setNote(k, "");
      onClose();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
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
            {lines.length > 0 && (
              <div
                className="rounded-md border bg-muted/40 p-2 text-sm"
                data-testid="slide-notes-summary"
              >
                <div className="mb-1 text-xs font-medium">{t("company.slideNotes.included")}</div>
                <ul className="list-inside list-disc">
                  {lines.map((l) => (
                    <li key={l} dir="auto">
                      {l}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant={decision === "declined" ? "destructive" : "default"}
            onClick={() => send.mutate()}
            disabled={send.isPending || (needsComment && full.length < 3)}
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
  const { role } = useWorkspace();
  const step = post.post_step;
  const showIdea = step === "idea" || step === "cancelled";
  // The post itself needs no heading or box around it: it is shown straight on the page.
  if (step === "post" || step === "ready")
    return (
      <PostFiles
        projectId={post.id}
        canNote={
          step === "post" &&
          post.post_step_state === "your_turn" &&
          allowedDecisions(role, "post").includes("changes_requested") &&
          post.post_revisions_left > 0
        }
      />
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {t(`company.content.${step === "cancelled" ? "idea" : step}`)}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {showIdea && <IdeaView text={post.original_idea} className="text-sm" />}
        {step === "plan" && <PlanSummary post={post} />}
        {step === "visuals" && (
          <p className="text-sm text-muted-foreground">{t("company.content.visualsSoon")}</p>
        )}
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

function PostFiles({ projectId, canNote = false }: { projectId: string; canNote?: boolean }) {
  const { t, locale, dir } = useI18n();
  const media = useImportedMedia(projectId);
  // Only pages that are stored can be shown (a released file has no page left).
  const pages = (media.data ?? []).filter((m) => isHtml(m) && isStored(m));
  const langs = [...new Set(pages.map((m) => m.language))];
  const [pick, setPick] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const lang = pick ?? (langs.includes(locale) ? locale : (langs[0] ?? null));
  if (media.isLoading) return <ListSkeleton rows={2} />;
  if (!pages.length)
    return <p className="text-sm text-muted-foreground">{t("company.content.noFiles")}</p>;
  const shown = pages.filter((m) => m.language === lang);
  const i = Math.min(index, shown.length - 1);
  const f = shown[i]!;
  const n = f.slide_index ?? i + 1;
  const step = (by: number) => setIndex((i + by + shown.length) % shown.length);
  const Prev = dir === "rtl" ? ArrowRight : ArrowLeft;
  const Next = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <div className="mx-auto flex w-full flex-col items-center gap-3">
      {langs.length > 1 && (
        <div className="flex gap-1 rounded-[11px] bg-muted p-[3px]" role="tablist">
          {langs.map((l) => (
            <Button
              key={l ?? "all"}
              size="sm"
              role="tab"
              aria-selected={l === lang}
              variant={l === lang ? "secondary" : "ghost"}
              onClick={() => {
                setPick(l);
                setIndex(0);
              }}
            >
              {l ? t(`imported.lang.${l}`) : t("finished.allLanguages")}
            </Button>
          ))}
        </div>
      )}
      <PageFrame row={f} />
      {isReel(f) && <p className="text-xs text-muted-foreground">{t("company.reelHint")}</p>}
      {shown.length > 1 && (
        <div className="flex items-center gap-3">
          <Button
            size="icon"
            variant="outline"
            className="rounded-full"
            aria-label={t("finished.prev")}
            onClick={() => step(-1)}
          >
            <Prev />
          </Button>
          <div className="flex items-center gap-1.5">
            {shown.map((x, k) => (
              <button
                key={x.id}
                type="button"
                aria-label={t("finished.counter", { i: k + 1, n: shown.length })}
                aria-current={k === i ? "true" : undefined}
                onClick={() => setIndex(k)}
                className={
                  "h-1.5 rounded-full transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none " +
                  (k === i ? "w-5 bg-primary" : "w-1.5 bg-foreground/25 hover:bg-foreground/45")
                }
              />
            ))}
          </div>
          <Button
            size="icon"
            variant="outline"
            className="rounded-full"
            aria-label={t("finished.next")}
            onClick={() => step(1)}
          >
            <Next />
          </Button>
        </div>
      )}
      {shown.length > 1 && (
        <p className="num text-xs text-muted-foreground">
          {t("finished.counter", { i: i + 1, n: shown.length })}
        </p>
      )}
      {canNote && (
        <div className="flex w-full max-w-md flex-col items-center">
          <SlideNote
            key={`${f.language ?? "all"}:${n}`}
            noteKey={`${f.language ?? "all"}:${n}`}
            n={n}
          />
        </div>
      )}
    </div>
  );
}

/**
 * One page of the post at its own shape, as large as fits: the full width of the column, up to the
 * screen height left after the top bar, the section dock and the slide controls (never under
 * 360px). A reel also gets its player bar under the picture.
 */
const FRAME_MAX_H = "max(360px, 100dvh - 290px)";
function PageFrame({ row }: { row: ImportedMediaRow }) {
  const w = row.width ?? 1080;
  const h = row.height ?? 1350;
  const bar = isReel(row) ? REEL_BAR : 0;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="w-full"
      style={{ maxWidth: `min(100%, calc((${FRAME_MAX_H} - ${bar}px) * ${w} / ${h}))` }}
      data-testid="post-page"
    >
      <div
        className="overflow-hidden rounded-[14px] shadow-[0_18px_40px_-22px_var(--glass-shadow)]"
        style={{
          height: width ? (width * h) / w + bar : undefined,
          aspectRatio: width ? undefined : `${w} / ${h}`,
        }}
      >
        <HtmlPage row={row} fill interactive={isReel(row)} />
      </div>
    </div>
  );
}

function SlideNote({ noteKey, n }: { noteKey: string; n: number }) {
  const { t } = useI18n();
  const { notes, setNote } = useContext(SlideNotesContext);
  const [open, setOpen] = useState(false);
  const value = notes[noteKey] ?? "";
  if (!open && !value)
    return (
      <Button size="sm" variant="ghost" className="w-fit" onClick={() => setOpen(true)}>
        <MessageSquare />
        {t("company.slideNotes.add", { n })}
      </Button>
    );
  return (
    <Textarea
      value={value}
      autoFocus={open && !value}
      maxLength={1000}
      rows={2}
      onChange={(e) => setNote(noteKey, e.target.value)}
      placeholder={t("company.slideNotes.placeholder", { n })}
      aria-label={t("company.slideNotes.placeholder", { n })}
      data-testid="slide-note"
      dir="auto"
    />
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
          <li key={r.id} className="rounded-[14px] border glass-panel px-3 py-2 text-sm">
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
