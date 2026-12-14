import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useMemo } from "react";
import { useI18n } from "@/lib/i18n";
import { fileLinks } from "@/lib/files";
import { useSignedUrls, useThumbUrls } from "@/lib/queries";
import { supabase } from "@/lib/supabase";
import type { ImportedMediaRow } from "@/types/db";
import { SandboxedPreview } from "./creative/SandboxedPreview";

/** A page's pointers at its shared files: @@asset:<brand-assets path>@@ (P5-T25, Storage). */
const TOKEN = /@@asset:([^@\s"'()<>]+)@@/g;
/** P8-T05: @@file:<file id>@@, a page file on R2. */
const FILE_TOKEN = /@@file:([0-9a-f-]{36})@@/g;

/** Height of the reel engine's player bar (sm-core.js `.sm-player`). */
export const REEL_BAR = 56;
export const isReel = (m: Pick<ImportedMediaRow, "metadata">) => !!m.metadata?.reel;

export const isHtml = (m: Pick<ImportedMediaRow, "kind" | "mime_type">) =>
  m.kind === "html" || m.mime_type === "text/html";

/** Whether the row still has its file or page (in Storage or as text), i.e. it wasn't released. */
export const isStored = (m: Pick<ImportedMediaRow, "storage_path" | "has_html">) =>
  !!m.storage_path || !!m.has_html;

export const asDataUrl = (blob: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });

/**
 * One HTML page of a post, ready to show.
 * - A page published before P8-T05 is a file in the media bucket; its @@asset:…@@ tokens become
 *   signed Storage URLs (brand-assets).
 * - A newer page is text in the row; its @@file:<id>@@ tokens become signed R2 links. Fonts are
 *   inlined as data URLs: the sandboxed frame has no origin, so R2 can't allow it to load fonts.
 * The page text is cached; the links last an hour and are refreshed with the query.
 * `small`: a card or tile, so pictures use their thumbnails (P5-T28); the viewer loads originals.
 */
export function useHtmlPage(row: ImportedMediaRow | undefined, enabled = true, small = false) {
  const path = row?.storage_path ?? undefined;
  const inline = !!row?.has_html;
  const assets = path ? (row?.metadata.assets ?? []) : [];
  const full = useSignedUrls(enabled && path && !small ? assets : [], "brand-assets");
  const thumbs = useThumbUrls(enabled && path && small ? assets : [], "brand-assets");
  const urls = small ? thumbs : full;

  const fontIds = inline ? (row?.metadata.fonts ?? []) : [];
  const fileIds = inline ? (row?.metadata.files ?? []).filter((id) => !fontIds.includes(id)) : [];
  const links = useQuery({
    queryKey: ["file-links", fileIds, small],
    enabled: enabled && fileIds.length > 0,
    staleTime: 50 * 60_000,
    queryFn: () => fileLinks(fileIds, small),
  });
  const fonts = useQuery({
    queryKey: ["file-data-urls", fontIds],
    enabled: enabled && fontIds.length > 0,
    staleTime: Infinity, // a file id never changes its bytes
    queryFn: async () => {
      const signed = await fileLinks(fontIds);
      const pairs = await Promise.all(
        Object.entries(signed).map(async ([id, url]) => {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`font ${id}: ${r.status}`);
          return [id, await asDataUrl(await r.blob())] as const;
        }),
      );
      return Object.fromEntries(pairs) as Record<string, string>;
    },
  });

  const page = useQuery({
    queryKey: inline ? ["html-page", row?.id, row?.checksum] : ["html-page", path],
    enabled: enabled && (inline || !!path),
    staleTime: Infinity,
    queryFn: async () => {
      if (inline) {
        const { data, error } = await supabase
          .from("imported_media")
          .select("html")
          .eq("id", row!.id)
          .single();
        if (error) throw error;
        return (data as { html: string | null }).html ?? "";
      }
      const { data, error } = await supabase.storage.from("media").download(path!);
      if (error) throw error;
      return data.text();
    },
  });
  const srcDoc = useMemo(() => {
    if (!page.data) return undefined;
    if (inline) {
      if ((fileIds.length > 0 && !links.data) || (fontIds.length > 0 && !fonts.data))
        return undefined;
      return page.data.replace(
        FILE_TOKEN,
        (_m, id: string) => links.data?.[id] ?? fonts.data?.[id] ?? "",
      );
    }
    if (assets.length > 0 && !urls.data) return undefined;
    return page.data.replace(TOKEN, (_m, p: string) => urls.data?.[p] ?? "");
  }, [
    page.data,
    inline,
    links.data,
    fonts.data,
    fileIds.length,
    fontIds.length,
    urls.data,
    assets.length,
  ]);
  return { srcDoc, error: page.error ?? urls.error ?? links.error ?? fonts.error };
}

/**
 * Shows a stored HTML page scaled to its box, in a sandboxed frame (no same-origin access).
 * `fill`: fit the parent's width and height; otherwise fit the width up to `maxHeight`.
 * `interactive` false: clicks go to whatever is behind it (cards with their own click).
 */
export function HtmlPage({
  row,
  load = true,
  fill = false,
  maxHeight,
  interactive = false,
}: {
  row: ImportedMediaRow;
  load?: boolean;
  fill?: boolean;
  maxHeight?: number;
  interactive?: boolean;
}) {
  const { t } = useI18n();
  const { srcDoc, error } = useHtmlPage(row, load, !interactive);
  // A reel plays with its own player bar only where it can be clicked (P8-T34)
  const reel = isReel(row) && interactive;
  if (error)
    return (
      <span className="flex flex-col items-center gap-1 p-2 text-center text-xs text-muted-foreground">
        <FileText className="size-5" />
        {t("finished.htmlFailed")}
      </span>
    );
  if (!srcDoc)
    return (
      <span className="p-2 text-center text-xs text-muted-foreground" aria-live="polite">
        {t("finished.htmlLoading")}
      </span>
    );
  return (
    <SandboxedPreview
      srcDoc={srcDoc}
      width={row.width ?? 1080}
      height={row.height ?? 1350}
      native={reel}
      bar={reel ? REEL_BAR : 0}
      fill={fill}
      maxHeight={maxHeight}
      interactive={interactive}
      title={row.file_name}
    />
  );
}
