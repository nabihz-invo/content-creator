import { useState } from "react";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { useWorkspace } from "@/lib/workspace";
import { useCompanyBrands } from "../setup/setup-data";
import { AssetCard } from "./AssetCard";
import { type LibraryEntry, useLibrary, waitsForCompany } from "./library-data";

const GROUPS: { key: string; test: (e: LibraryEntry) => boolean }[] = [
  { key: "library.group.yours", test: waitsForCompany },
  { key: "library.group.making", test: (e) => e.status === "to_make" },
  { key: "library.group.approved", test: (e) => e.status === "approved" },
];

/** The brand's asset library (P8-T33): pictures, backgrounds, music and voices, with decisions. */
export function LibraryPage() {
  const { t } = useI18n();
  const { workspaceId } = useWorkspace();
  const brands = useCompanyBrands(workspaceId);
  const [pick, setPick] = useState<string>();
  const brandId = pick ?? brands.data?.[0]?.id;
  const lib = useLibrary({ brandId });
  if (brands.isLoading) return <ListSkeleton rows={4} />;
  if (brands.isError) return <ErrorState error={brands.error} />;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t("library.brandTitle")} subtitle={t("library.brandSubtitle")} />
      {(brands.data?.length ?? 0) > 1 && (
        <div className="flex items-center gap-2">
          <Label htmlFor="lib-brand">{t("social.brand")}</Label>
          <NativeSelect
            id="lib-brand"
            value={brandId}
            onChange={(e) => setPick(e.target.value)}
            className="w-56"
          >
            {brands.data!.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      {lib.isLoading ? (
        <ListSkeleton rows={4} />
      ) : lib.isError ? (
        <ErrorState error={lib.error} />
      ) : (lib.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("library.brandEmpty")}</p>
      ) : (
        GROUPS.map((g) => {
          const list = (lib.data ?? []).filter(g.test);
          if (!list.length) return null;
          return (
            <section key={g.key} className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">
                {t(g.key as MessageKey)} ({list.length})
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((e) => (
                  <AssetCard key={e.id} entry={e} />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

/** A post's visuals (P8-T18): the library entries made for it, with the same decisions. */
export function PostVisuals({ projectId }: { projectId: string }) {
  const { t } = useI18n();
  const lib = useLibrary({ projectId });
  const list = lib.data ?? [];
  if (!list.length) return null;
  const waiting = list.filter(waitsForCompany).length;
  return (
    <section className="flex flex-col gap-2" data-testid="post-visuals">
      <h2 className="text-base font-semibold">
        {t("library.visuals")}
        {waiting > 0 && (
          <span className="ms-2 text-sm font-normal text-muted-foreground">
            {t("library.visualsWaiting", { n: waiting })}
          </span>
        )}
      </h2>
      <p className="text-sm text-muted-foreground">{t("library.visualsHint")}</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {list.map((e) => (
          <AssetCard key={e.id} entry={e} />
        ))}
      </ul>
    </section>
  );
}
