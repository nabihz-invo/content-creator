import { Download, ExternalLink, FileArchive, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/friendly-error";
import { fileUrl, type StoredFile } from "@/lib/files";
import { formatDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { groupDelivery, useDeliveredFiles, useDeliveryPreviews } from "./delivery-data";

const mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** "Your finished files": each language's pictures/videos to view or download, and the zip (P8-T20). */
export function DeliveredPanel({ projectId }: { projectId: string }) {
  const { t, locale } = useI18n();
  const files = useDeliveredFiles(projectId);
  const previews = useDeliveryPreviews(files.data);
  const list = files.data ?? [];
  if (!list.length) return null;
  const { zip, languages } = groupDelivery(list);
  const expired = list.every((f) => f.status === "expired");
  const until = list.find((f) => f.status === "ready" && f.expires_at)?.expires_at;

  async function download(f: StoredFile) {
    try {
      window.location.assign(await fileUrl(f.id, true));
    } catch (e) {
      toast.error(friendlyError(e, locale));
    }
  }
  async function view(f: StoredFile) {
    const w = window.open("", "_blank");
    try {
      const url = await fileUrl(f.id);
      if (w) {
        w.opener = null;
        w.location.href = url;
      } else window.location.assign(url);
    } catch (e) {
      w?.close();
      toast.error(friendlyError(e, locale));
    }
  }

  return (
    <section data-testid="delivered-panel" className="flex flex-col gap-4 rounded-[14px] border glass-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-medium">
          <PackageCheck className="size-5 text-success" />
          {t("delivered.title")}
        </h2>
        {zip && zip.status === "ready" && (
          <Button size="sm" data-testid="delivered-zip" onClick={() => void download(zip)}>
            <FileArchive />
            {t("delivered.zip", { size: mb(zip.size_bytes) })}
          </Button>
        )}
      </div>
      {expired ? (
        <p className="text-sm text-muted-foreground">{t("delivered.expired")}</p>
      ) : (
        until && (
          <p className="text-xs text-muted-foreground">{t("delivered.until", { date: formatDay(until, locale) })}</p>
        )
      )}
      {languages.map((g) => (
        <div key={g.language ?? "all"} className="flex flex-col gap-2" data-testid={`delivered-${g.language ?? "all"}`}>
          <h3 className="text-sm font-medium text-muted-foreground">
            {t(g.language === "ar" ? "delivered.lang.ar" : g.language === "en" ? "delivered.lang.en" : "delivered.lang.all")}
          </h3>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {g.files.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 rounded-md border p-2">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded bg-muted">
                  {previews.data?.[f.id] ? (
                    <img src={previews.data[f.id]} alt={f.file_name} className="size-full object-contain" loading="lazy" />
                  ) : (
                    <span className="px-2 text-center text-xs text-muted-foreground">{f.mime_type.split("/")[1]?.toUpperCase()}</span>
                  )}
                </div>
                <div className="truncate text-xs" dir="ltr" title={f.file_name}>
                  {f.file_name} · {mb(f.size_bytes)}
                </div>
                {f.status === "ready" && (
                  <div className="flex gap-1">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => void view(f)}>
                      <ExternalLink />
                      {t("delivered.view")}
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-8"
                      aria-label={t("delivered.download")}
                      onClick={() => void download(f)}
                    >
                      <Download />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
