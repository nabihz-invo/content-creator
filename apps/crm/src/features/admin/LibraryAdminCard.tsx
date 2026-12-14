import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Library, Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { withType } from "@/features/company/setup/setup-data";
import type { LibraryEntry } from "@/features/company/library/library-data";
import { uploadFile } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { supabase } from "@/lib/supabase";
import type { CompanyBrand } from "./admin-api";

/**
 * The team's side of a company's brand libraries (P8-T33, D3): entries to make, with the upload of the
 * made picture or sound (R2), which then waits for the company's approval.
 */
export function LibraryAdminCard({
  companyId,
  brands,
}: {
  companyId: string;
  brands: CompanyBrand[];
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["admin-brand-library", companyId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_brand_assets", { p_company_id: companyId });
      if (error) throw error;
      return (data ?? []) as LibraryEntry[];
    },
  });
  const input = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<LibraryEntry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const brandName = (id: string) => brands.find((b) => b.id === id)?.name ?? "";
  const open = (list.data ?? []).filter((e) => e.status !== "approved" && e.status !== "retired");

  async function onPick(files: FileList | null) {
    const f = files?.[0];
    if (!f || !target) return;
    setBusy(target.id);
    try {
      const typed = withType(f);
      const kind = typed.type.startsWith("audio/") ? "audio" : "image";
      const stored = await uploadFile(typed, {
        workspaceId: companyId,
        kind,
        brandId: target.brand_id,
        code: target.code,
      });
      const { error } = await supabase.rpc("brand_asset_attach", {
        p_asset_id: target.id,
        p_file_id: stored.id,
      });
      if (error) throw error;
      toast.success(t("admin.library.uploaded", { code: target.code }));
      void qc.invalidateQueries({ queryKey: ["admin-brand-library", companyId] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      setTarget(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Card data-testid="admin-library">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Library className="size-4" />
          {t("admin.library.title")}
        </CardTitle>
        <CardDescription>{t("admin.library.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("admin.library.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {open.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-mono text-xs">{e.code}</span>
                <Badge variant="outline">{t(`library.status.${e.status}` as MessageKey)}</Badge>
                <span className="min-w-0 flex-1 truncate" dir="auto" title={e.prompt ?? e.title}>
                  {e.title}
                  <span className="text-muted-foreground"> · {brandName(e.brand_id)}</span>
                </span>
                {e.comment && (
                  <span className="w-full text-xs text-muted-foreground" dir="auto">
                    {t("plan.yourComment")}: {e.comment}
                  </span>
                )}
                {(e.status === "to_make" || e.status === "uploaded") && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => {
                      setTarget(e);
                      input.current?.click();
                    }}
                  >
                    {busy === e.id ? <Loader2 className="animate-spin" /> : <Upload />}
                    {t("admin.library.upload")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <input
          ref={input}
          type="file"
          className="hidden"
          accept=".png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a"
          data-testid="admin-library-upload"
          onChange={(ev) => void onPick(ev.target.files)}
        />
      </CardContent>
    </Card>
  );
}
