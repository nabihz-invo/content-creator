import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lightbulb, Loader2, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@/lib/friendly-error";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { supabase } from "@/lib/supabase";
import { useWorkspace } from "@/lib/workspace";
import { useCompanyBrands } from "../setup/setup-data";
import { useCompanyUsage } from "../UsageCard";

const FORMATS = ["image", "carousel", "reel", "story"] as const;

/** Idea requests on their way (P8-T17): "5 ideas about Eid are on their way". */
export function useIdeaRequests(workspaceId: string | null) {
  return useQuery({
    queryKey: ["idea-requests", workspaceId],
    enabled: !!workspaceId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_requests")
        .select("id, payload, created_at")
        .eq("workspace_id", workspaceId!)
        .eq("kind", "generate_ideas")
        .in("status", ["open", "working"])
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as { id: string; payload: { topic?: string; count?: number } }[];
    },
  });
}

/** "Add an idea" and "Ask for ideas" on Your posts, for company admins and editors (P8-T17). */
export function IdeaActions() {
  const { t } = useI18n();
  const { workspaceId, can } = useWorkspace();
  const requests = useIdeaRequests(workspaceId);
  const [open, setOpen] = useState<"add" | "ask" | null>(null);
  if (!can("edit")) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setOpen("add")} data-testid="idea-add">
          <Plus />
          {t("ideas.add")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen("ask")} data-testid="idea-ask">
          <Sparkles />
          {t("ideas.ask")}
        </Button>
      </div>
      {(requests.data ?? []).map((r) => (
        <p
          key={r.id}
          className="flex items-center gap-2 text-sm text-muted-foreground"
          data-testid="idea-request"
        >
          <Lightbulb className="size-4 text-primary" />
          <span dir="auto">
            {t("ideas.onTheWay", { n: r.payload.count ?? 5, topic: r.payload.topic ?? "" })}
          </span>
        </p>
      ))}
      {open === "add" && <AddIdeaDialog onClose={() => setOpen(null)} />}
      {open === "ask" && <AskIdeasDialog onClose={() => setOpen(null)} />}
    </div>
  );
}

function BrandField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const { workspaceId } = useWorkspace();
  const brands = useCompanyBrands(workspaceId);
  const list = brands.data ?? [];
  if (list.length < 2) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="idea-brand">{t("ideas.brand")}</Label>
      <NativeSelect id="idea-brand" value={value} onChange={(e) => onChange(e.target.value)}>
        {list.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

function useDefaultBrand() {
  const { workspaceId } = useWorkspace();
  const brands = useCompanyBrands(workspaceId);
  return brands.data?.[0]?.id ?? "";
}

function AddIdeaDialog({ onClose }: { onClose: () => void }) {
  const { t, locale } = useI18n();
  const { workspaceId } = useWorkspace();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const first = useDefaultBrand();
  const [brand, setBrand] = useState("");
  const [title, setTitle] = useState("");
  const [idea, setIdea] = useState("");
  const [format, setFormat] = useState<(typeof FORMATS)[number]>("image");
  const [language, setLanguage] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("company_add_idea", {
        p_workspace_id: workspaceId!,
        p_brand_id: brand || first,
        p_title: title.trim(),
        p_idea: idea.trim(),
        p_format: format,
        p_language: language || null,
        p_preferred_date: date || null,
        p_notes: notes.trim() || null,
      });
      if (error) throw error;
      return data as { project_id: string; created: boolean };
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["company-posts"] });
      void qc.invalidateQueries({ queryKey: ["company-usage"] });
      toast.success(t(r.created ? "ideas.added" : "ideas.duplicate"));
      onClose();
      void navigate(`/posts/${r.project_id}`);
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const ready = title.trim().length >= 3 && idea.trim().length >= 10 && !!(brand || first);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("ideas.add")}</DialogTitle>
          <DialogDescription>{t("ideas.addHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <BrandField value={brand || first} onChange={setBrand} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="idea-title">{t("ideas.title")}</Label>
            <Input
              id="idea-title"
              value={title}
              maxLength={120}
              dir="auto"
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="idea-text">{t("ideas.idea")}</Label>
            <Textarea
              id="idea-text"
              value={idea}
              maxLength={4000}
              dir="auto"
              onChange={(e) => setIdea(e.target.value)}
              placeholder={t("ideas.ideaPlaceholder")}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="idea-format">{t("ideas.format")}</Label>
              <NativeSelect
                id="idea-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as (typeof FORMATS)[number])}
              >
                {FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {t(`admin.format.${f}` as MessageKey)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="idea-lang">{t("ideas.language")}</Label>
              <NativeSelect
                id="idea-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="">{t("ideas.lang.both")}</option>
                <option value="en">{t("delivered.lang.en")}</option>
                <option value="ar">{t("delivered.lang.ar")}</option>
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="idea-date">{t("ideas.date")}</Label>
              <Input
                id="idea-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="idea-notes">{t("ideas.form.notes")}</Label>
            <Textarea
              id="idea-notes"
              value={notes}
              maxLength={2000}
              dir="auto"
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("ideas.cancel")}
          </Button>
          <Button
            onClick={() => save.mutate()}
            disabled={!ready || save.isPending}
            data-testid="idea-save"
          >
            {save.isPending && <Loader2 className="animate-spin" />}
            {t("ideas.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AskIdeasDialog({ onClose }: { onClose: () => void }) {
  const { t, locale } = useI18n();
  const { workspaceId } = useWorkspace();
  const qc = useQueryClient();
  const first = useDefaultBrand();
  const [brand, setBrand] = useState("");
  const [topic, setTopic] = useState("");
  const usage = useCompanyUsage(workspaceId).data;
  // Never offer more ideas than the plan has left this month (the server refuses them anyway).
  const max =
    usage && !usage.unlimited && usage.ideas ? Math.max(1, Math.min(30, usage.ideas.left)) : 30;
  const [picked, setCount] = useState(5);
  const count = Math.min(picked, max);
  const [formats, setFormats] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const ask = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("agent_request_create", {
        p_workspace_id: workspaceId!,
        p_kind: "generate_ideas",
        p_payload: { topic: topic.trim(), count, formats, notes: notes.trim() || null },
        p_brand_id: brand || first || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["idea-requests"] });
      toast.success(t("ideas.asked"));
      onClose();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const toggle = (f: string) =>
    setFormats((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("ideas.ask")}</DialogTitle>
          <DialogDescription>{t("ideas.askHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <BrandField value={brand || first} onChange={setBrand} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ask-topic">{t("ideas.topic")}</Label>
            <Input
              id="ask-topic"
              value={topic}
              maxLength={300}
              dir="auto"
              onChange={(e) => setTopic(e.target.value)}
              placeholder={t("ideas.topicPlaceholder")}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ask-count">{t("ideas.form.count")}</Label>
            <Input
              id="ask-count"
              type="number"
              min={1}
              max={max}
              value={count}
              className="w-24"
              onChange={(e) => setCount(Math.max(1, Math.min(max, Number(e.target.value) || 1)))}
            />
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-sm font-medium">{t("ideas.formats")}</legend>
            <div className="flex flex-wrap gap-2">
              {FORMATS.map((f) => (
                <Button
                  key={f}
                  type="button"
                  size="sm"
                  variant={formats.includes(f) ? "secondary" : "outline"}
                  aria-pressed={formats.includes(f)}
                  onClick={() => toggle(f)}
                >
                  {t(`admin.format.${f}` as MessageKey)}
                </Button>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ask-notes">{t("ideas.form.notes")}</Label>
            <Textarea
              id="ask-notes"
              value={notes}
              maxLength={2000}
              dir="auto"
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("ideas.cancel")}
          </Button>
          <Button
            onClick={() => ask.mutate()}
            disabled={topic.trim().length < 3 || ask.isPending}
            data-testid="ask-send"
          >
            {ask.isPending && <Loader2 className="animate-spin" />}
            {t("ideas.form.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
