import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Loader2, MessageSquare, Music, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { fileUrl } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { supabase } from "@/lib/supabase";
import { useWorkspace } from "@/lib/workspace";
import type { LibraryEntry } from "./library-data";

const VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  proposed: "destructive",
  uploaded: "destructive",
  to_make: "outline",
  approved: "default",
};

export function AssetPreview({ entry }: { entry: LibraryEntry }) {
  const url = useQuery({
    queryKey: ["file-url", entry.file_id],
    enabled: !!entry.file_id,
    staleTime: 10 * 60_000,
    queryFn: () => fileUrl(entry.file_id!),
  });
  if (!entry.file_id) return null;
  if (!url.data)
    return (
      <div className="grid h-32 place-items-center rounded bg-muted">
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      </div>
    );
  if (entry.kind === "music" || entry.kind === "voice")
    return (
      <div className="flex items-center gap-2 rounded bg-muted p-2">
        <Music className="size-4 shrink-0 text-muted-foreground" />
        <audio controls src={url.data} className="h-8 w-full" />
      </div>
    );
  return (
    <div className="grid place-items-center overflow-hidden rounded bg-muted">
      <img src={url.data} alt={entry.title} className="max-h-64 max-w-full object-contain" />
    </div>
  );
}

/**
 * One library entry: what it shows, its status and the company's decision (P8-T18/T33).
 * proposed → "OK, make it" / comment; uploaded → approve / ask for it again.
 */
export function AssetCard({ entry }: { entry: LibraryEntry }) {
  const { t, locale } = useI18n();
  const { can } = useWorkspace();
  const qc = useQueryClient();
  const [commenting, setCommenting] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: async (decision: "approve" | "comment") => {
      const { error } = await supabase.rpc("brand_asset_review", {
        p_asset_id: entry.id,
        p_decision: decision,
        p_comment: note.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setCommenting(false);
      setNote("");
      void qc.invalidateQueries({ queryKey: ["brand-library"] });
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const open = can("edit") && (entry.status === "proposed" || entry.status === "uploaded");

  return (
    <li
      className="flex flex-col gap-2 rounded-[14px] border glass-panel p-3 text-sm"
      data-testid="asset-card"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs">{entry.code}</span>
        <Badge variant="secondary">{t(`plan.asset.${entry.kind}` as MessageKey)}</Badge>
        <Badge variant={VARIANT[entry.status] ?? "outline"} className="ms-auto">
          {t(`library.status.${entry.status}` as MessageKey)}
        </Badge>
      </div>
      <AssetPreview entry={entry} />
      <p className="font-medium" dir="auto">
        {entry.title}
      </p>
      {entry.where_to_use && (
        <p className="text-xs text-muted-foreground" dir="auto">
          {t("library.where")}: {entry.where_to_use}
        </p>
      )}
      {entry.licence && (
        <p className="text-xs text-muted-foreground" dir="auto">
          {t("library.licence")}: {entry.licence}
        </p>
      )}
      {entry.prompt && (
        <div>
          <button
            type="button"
            className="flex items-center gap-1 text-xs text-muted-foreground hover:underline"
            onClick={() => setShowPrompt((v) => !v)}
            aria-expanded={showPrompt}
          >
            <ChevronDown className="size-3" />
            {t("library.prompt")}
          </button>
          {showPrompt && (
            <p className="mt-1 whitespace-pre-wrap rounded bg-muted p-2 text-xs" dir="ltr">
              {entry.prompt}
            </p>
          )}
        </div>
      )}
      {entry.comment && (
        <p className="text-xs" dir="auto">
          <span className="font-medium">{t("plan.yourComment")}: </span>
          {entry.comment}
        </p>
      )}
      {open && (
        <div className="flex flex-col gap-2">
          {commenting && (
            <Textarea
              value={note}
              maxLength={2000}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("library.commentPlaceholder")}
              aria-label={t("library.commentPlaceholder")}
              dir="auto"
            />
          )}
          <div className="flex flex-wrap gap-2">
            {!commenting && (
              <Button
                size="sm"
                onClick={() => decide.mutate("approve")}
                disabled={decide.isPending}
              >
                <Check />
                {t(entry.status === "proposed" ? "library.okMake" : "library.approve")}
              </Button>
            )}
            {commenting ? (
              <Button
                size="sm"
                variant="outline"
                disabled={!note.trim() || decide.isPending}
                onClick={() => decide.mutate("comment")}
              >
                <Send />
                {t("social.comments.send")}
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setCommenting(true)}>
                <MessageSquare />
                {t(entry.status === "proposed" ? "library.comment" : "library.again")}
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
