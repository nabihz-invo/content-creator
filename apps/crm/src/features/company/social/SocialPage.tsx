import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { deleteFile, fileUrl, uploadFile } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { supabase } from "@/lib/supabase";
import { useWorkspace } from "@/lib/workspace";
import { useCompanyBrands, withType } from "../setup/setup-data";
import {
  PLATFORMS,
  type Platform,
  REPORT_ACCEPT,
  type SocialReport,
  useAnalysisRequests,
  useAnalysisStatus,
  useReportFiles,
  useReportPage,
  useReports,
  useRequestComments,
  useSocialLinks,
} from "./social-data";

const KEYS = [
  "social-links",
  "social-status",
  "report-files",
  "social-requests",
  "social-reports",
  "request-comments",
];
function useRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const key of KEYS) void qc.invalidateQueries({ queryKey: [key] });
  };
}

/**
 * Social media analysis (P8-T31): the brand's pages and competitors, its insights exports and
 * screenshots, asking AIPHIN for an analysis, and reading the reports (sandboxed page) with comments.
 */
export function SocialPage() {
  const { t } = useI18n();
  const { workspaceId } = useWorkspace();
  const brands = useCompanyBrands(workspaceId);
  const [picked, setPicked] = useState<string>();
  if (brands.isLoading) return <ListSkeleton rows={4} />;
  if (brands.isError) return <ErrorState error={brands.error} />;
  const list = brands.data ?? [];
  const brandId = picked ?? list[0]?.id;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t("social.title")} subtitle={t("social.subtitle")} />
      {list.length > 1 && (
        <div className="flex items-center gap-2">
          <Label htmlFor="social-brand">{t("social.brand")}</Label>
          <NativeSelect
            id="social-brand"
            value={brandId}
            onChange={(e) => setPicked(e.target.value)}
            className="w-56"
          >
            {list.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      {!brandId ? (
        <p className="text-sm text-muted-foreground">{t("social.noBrand")}</p>
      ) : (
        <BrandAnalysis key={brandId} brandId={brandId} />
      )}
    </div>
  );
}

function BrandAnalysis({ brandId }: { brandId: string }) {
  const reports = useReports(brandId);
  const [open, setOpen] = useState<string | null>(null);
  const shown = reports.data?.find((r) => r.id === open);
  return (
    <>
      <AskCard brandId={brandId} />
      <ReportsCard
        reports={reports.data ?? []}
        loading={reports.isLoading}
        onOpen={setOpen}
        openId={open}
      />
      {shown && <ReportViewer report={shown} />}
      <div className="grid gap-5 lg:grid-cols-2">
        <LinksCard brandId={brandId} />
        <InsightsCard brandId={brandId} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
function AskCard({ brandId }: { brandId: string }) {
  const { t, locale } = useI18n();
  const { workspaceId, can } = useWorkspace();
  const status = useAnalysisStatus(brandId);
  const requests = useAnalysisRequests(brandId);
  const refresh = useRefresh();
  const [note, setNote] = useState("");
  const ask = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("agent_request_create", {
        p_workspace_id: workspaceId!,
        p_kind: "analyse_social",
        p_payload: { note: note.trim() },
        p_brand_id: brandId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNote("");
      toast.success(t("social.ask.sent"));
      refresh();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const s = status.data;
  const date = (d: string) =>
    new Date(d).toLocaleDateString(locale === "ar" ? "ar" : "en", { dateStyle: "medium" });
  const latest = requests.data?.[0];

  let line: string | null = null;
  if (s?.busy) line = t("social.ask.busy");
  else if (s?.rule === "none") line = t("social.ask.none");
  else if (s?.rule === "once" && s.last_done) line = t("social.ask.onceUsed");
  else if (s?.next_from) line = t("social.ask.nextFrom", { date: date(s.next_from) });

  return (
    <Card data-testid="social-ask">
      <CardHeader>
        <CardTitle>{t("social.ask.title")}</CardTitle>
        <CardDescription>
          {s ? t(`social.rule.${s.rule}` as MessageKey) : t("social.ask.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {latest && latest.status === "failed" && (
          <p className="text-sm text-destructive">{t("social.ask.failed")}</p>
        )}
        {line && (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {line}
          </p>
        )}
        {can("edit") && s?.can_ask && (
          <>
            <Label htmlFor="social-note">{t("social.ask.note")}</Label>
            <Textarea
              id="social-note"
              value={note}
              maxLength={2000}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("social.ask.notePlaceholder")}
              dir="auto"
            />
            <Button className="w-fit" onClick={() => ask.mutate()} disabled={ask.isPending}>
              {ask.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              {t("social.ask.button")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
function ReportsCard({
  reports,
  loading,
  onOpen,
  openId,
}: {
  reports: SocialReport[];
  loading: boolean;
  onOpen: (id: string) => void;
  openId: string | null;
}) {
  const { t, locale } = useI18n();
  const month = (d: string) =>
    new Date(d + "T00:00:00").toLocaleDateString(locale === "ar" ? "ar" : "en", {
      month: "long",
      year: "numeric",
    });
  return (
    <Card data-testid="social-reports">
      <CardHeader>
        <CardTitle>{t("social.reports.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <ListSkeleton rows={2} />
        ) : reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("social.reports.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
                <FileText className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium" dir="auto">
                    {r.title}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {month(r.period)}
                    {r.version > 1 && ` · ${t("social.reports.version", { n: r.version })}`}
                  </div>
                  {r.summary && (
                    <p className="mt-1 text-sm text-muted-foreground" dir="auto">
                      {r.summary}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant={openId === r.id ? "secondary" : "outline"}
                  onClick={() => onOpen(r.id)}
                >
                  {t("social.reports.open")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ReportViewer({ report }: { report: SocialReport }) {
  const { t } = useI18n();
  const { srcDoc, error } = useReportPage(report);
  return (
    <Card data-testid="social-report-viewer">
      <CardHeader>
        <CardTitle dir="auto">{report.title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error ? (
          <p className="text-sm text-destructive">{t("social.reports.failed")}</p>
        ) : !srcDoc ? (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {t("finished.htmlLoading")}
          </p>
        ) : (
          // Untrusted page text: scripts only, no same-origin access (ADR-0004/0007).
          <iframe
            title={report.title}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className="h-[75vh] w-full rounded-lg border bg-white"
          />
        )}
        {report.request_id && <Comments requestId={report.request_id} />}
      </CardContent>
    </Card>
  );
}

function Comments({ requestId }: { requestId: string }) {
  const { t, locale } = useI18n();
  const comments = useRequestComments(requestId);
  const refresh = useRefresh();
  const [body, setBody] = useState("");
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("agent_request_comment", {
        p_id: requestId,
        p_body: body.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setBody("");
      refresh();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <section className="flex flex-col gap-2" aria-label={t("social.comments.title")}>
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <MessageSquare className="size-4" />
        {t("social.comments.title")}
      </h3>
      {(comments.data ?? []).map((c) => (
        <div key={c.id} className="rounded-lg border bg-muted/40 p-2 text-sm">
          <div className="mb-1 text-xs text-muted-foreground">
            <bdi>{t(`social.comments.by.${c.author_kind}` as MessageKey)}</bdi> ·{" "}
            <bdi>{new Date(c.created_at).toLocaleString(locale === "ar" ? "ar" : "en")}</bdi>
          </div>
          <p className="whitespace-pre-wrap" dir="auto">
            {c.body}
          </p>
        </div>
      ))}
      <Textarea
        value={body}
        maxLength={4000}
        onChange={(e) => setBody(e.target.value)}
        placeholder={t("social.comments.placeholder")}
        aria-label={t("social.comments.placeholder")}
        dir="auto"
      />
      <Button
        size="sm"
        className="w-fit"
        disabled={!body.trim() || send.isPending}
        onClick={() => send.mutate()}
      >
        <Send />
        {t("social.comments.send")}
      </Button>
    </section>
  );
}

// ---------------------------------------------------------------------------
function LinksCard({ brandId }: { brandId: string }) {
  const { t, locale } = useI18n();
  const { can } = useWorkspace();
  const links = useSocialLinks(brandId);
  const status = useAnalysisStatus(brandId);
  const refresh = useRefresh();
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [competitor, setCompetitor] = useState(false);
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("social_link_save", {
        p_brand_id: brandId,
        p_platform: platform,
        p_url: url.trim(),
        p_label: label.trim() || null,
        p_competitor: competitor,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setUrl("");
      setLabel("");
      refresh();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("social_link_delete", { p_id: id });
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const own = (links.data ?? []).filter((l) => !l.competitor);
  const rivals = (links.data ?? []).filter((l) => l.competitor);
  const withRivals = status.data?.rule === "monthly_competitors";

  const row = (l: (typeof own)[number]) => (
    <li key={l.id} className="flex items-center gap-2 py-1.5 text-sm">
      <Badge variant="secondary">{t(`social.platform.${l.platform}` as MessageKey)}</Badge>
      <a
        href={l.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-w-0 flex-1 items-center gap-1 truncate text-primary hover:underline"
        dir="ltr"
      >
        <span className="truncate">{l.label ?? l.url}</span>
        <ExternalLink className="size-3 shrink-0" />
      </a>
      {can("edit") && (
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={t("social.links.remove")}
          onClick={() => remove.mutate(l.id)}
          disabled={remove.isPending}
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );

  return (
    <Card data-testid="social-links">
      <CardHeader>
        <CardTitle>{t("social.links.title")}</CardTitle>
        <CardDescription>{t("social.links.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <h3 className="text-sm font-medium">{t("social.links.own")}</h3>
          {own.length ? (
            <ul className="divide-y">{own.map(row)}</ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("social.links.ownEmpty")}</p>
          )}
        </div>
        <div>
          <h3 className="text-sm font-medium">{t("social.links.rivals")}</h3>
          {!withRivals && status.data && (
            <p className="text-xs text-muted-foreground">{t("social.links.rivalsPlan")}</p>
          )}
          {rivals.length > 0 && <ul className="divide-y">{rivals.map(row)}</ul>}
        </div>
        {can("edit") && (
          <form
            className="flex flex-col gap-2 rounded-lg border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim()) add.mutate();
            }}
          >
            <div className="flex flex-wrap gap-2">
              <NativeSelect
                value={platform}
                onChange={(e) => setPlatform(e.target.value as Platform)}
                aria-label={t("social.links.platform")}
                className="w-36"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {t(`social.platform.${p}` as MessageKey)}
                  </option>
                ))}
              </NativeSelect>
              <Input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://"
                aria-label={t("social.links.url")}
                className="min-w-48 flex-1"
                dir="ltr"
              />
            </div>
            <Input
              value={label}
              maxLength={100}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t("social.links.label")}
              aria-label={t("social.links.label")}
              dir="auto"
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={competitor} onCheckedChange={(v) => setCompetitor(v === true)} />
              {t("social.links.isRival")}
            </label>
            <Button type="submit" size="sm" className="w-fit" disabled={add.isPending}>
              <Plus />
              {t("social.links.add")}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
function InsightsCard({ brandId }: { brandId: string }) {
  const { t, locale } = useI18n();
  const { workspaceId, can } = useWorkspace();
  const files = useReportFiles(workspaceId, brandId);
  const refresh = useRefresh();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onPick(list: FileList | null) {
    if (!list?.length || !workspaceId) return;
    setBusy(true);
    try {
      for (const f of [...list])
        await uploadFile(withType(f), { workspaceId, kind: "report", brandId });
      toast.success(t("setup.files.uploaded", { n: list.length }));
    } catch (e) {
      toast.error(friendlyError(e, locale));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
      refresh();
    }
  }
  const remove = useMutation({
    mutationFn: (id: string) => deleteFile(id),
    onSuccess: refresh,
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  async function download(id: string) {
    try {
      window.open(await fileUrl(id, true), "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(friendlyError(e, locale));
    }
  }

  return (
    <Card data-testid="social-insights">
      <CardHeader>
        <CardTitle>{t("social.insights.title")}</CardTitle>
        <CardDescription>{t("social.insights.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {(files.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("social.insights.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {files.data!.map((f) => (
              <li key={f.id} className="flex items-center gap-2 py-1.5 text-sm">
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate" title={f.file_name} dir="auto">
                  {f.file_name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {new Date(f.created_at).toLocaleDateString(locale === "ar" ? "ar" : "en")}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={t("social.insights.download")}
                  onClick={() => void download(f.id)}
                >
                  <Download />
                </Button>
                {can("edit") && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={t("setup.files.remove")}
                    onClick={() => remove.mutate(f.id)}
                    disabled={remove.isPending}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {can("edit") && (
          <>
            <input
              ref={input}
              type="file"
              className="hidden"
              accept={REPORT_ACCEPT}
              multiple
              data-testid="upload-report"
              onChange={(e) => void onPick(e.target.files)}
            />
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Upload />}
              {t("social.insights.upload")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
