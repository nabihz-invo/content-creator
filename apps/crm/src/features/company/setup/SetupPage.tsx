import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileText, KeyRound, Loader2, Plus, Trash2, Upload } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useNavigate } from "react-router";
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
import { deleteFile, fileUrl, type StoredFile, uploadFile } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";
import {
  type BrandKit,
  type CompanyProfile,
  cleanKit,
  kitFromBrand,
  useBrandFiles,
  useCompanyBrands,
  useCompanyProfile,
  useSecretStatus,
  withType,
} from "./setup-data";

const STEPS = ["company", "brand", "look", "screens", "voice", "finish"] as const;
type SetupStep = (typeof STEPS)[number];

/** Company setup (P8-T16, D8): profile → brand → look → screens → voice → finish. Company admins. */
export function SetupPage() {
  const { t } = useI18n();
  const { workspaceId, role } = useWorkspace();
  const profile = useCompanyProfile(workspaceId);
  const brands = useCompanyBrands(workspaceId);
  const [step, setStep] = useState<SetupStep>("company");

  if (role !== "admin")
    return <p className="text-sm text-muted-foreground">{t("setup.adminOnly")}</p>;
  if (profile.isLoading || brands.isLoading) return <ListSkeleton rows={5} />;
  if (profile.isError) return <ErrorState error={profile.error} />;
  if (brands.isError) return <ErrorState error={brands.error} />;
  const brand = brands.data?.[0];
  const next = () => setStep(STEPS[Math.min(STEPS.indexOf(step) + 1, STEPS.length - 1)]!);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t("setup.title")} subtitle={t("setup.subtitle")} />
      <nav className="flex flex-wrap gap-1" aria-label={t("setup.title")}>
        {STEPS.map((s, i) => (
          <Button
            key={s}
            size="sm"
            variant={s === step ? "secondary" : "ghost"}
            aria-current={s === step ? "step" : undefined}
            disabled={(s === "look" || s === "screens") && !brand}
            onClick={() => setStep(s)}
          >
            <span className="text-muted-foreground">{i + 1}.</span> {t(`setup.step.${s}`)}
          </Button>
        ))}
      </nav>
      {step === "company" && <CompanyStep profile={profile.data!} onDone={next} />}
      {step === "brand" && (
        <BrandStep brandId={brand?.id} initial={kitFromBrand(brand)} onDone={next} />
      )}
      {step === "look" && brand && (
        <LookStep brandId={brand.id} initial={kitFromBrand(brand)} onDone={next} />
      )}
      {step === "screens" && brand && <ScreensStep brandId={brand.id} onDone={next} />}
      {step === "voice" && <VoiceStep onDone={next} />}
      {step === "finish" && <FinishStep profile={profile.data!} hasBrand={!!brand} />}
    </div>
  );
}

function Section({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {children}
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t pt-4">{footer}</div>}
      </CardContent>
    </Card>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const key of [
      "company-profile",
      "company-brands",
      "brand-files",
      "company-secrets",
      "membership",
    ])
      void qc.invalidateQueries({ queryKey: [key] });
  };
}

// ---------------------------------------------------------------------------
function CompanyStep({ profile, onDone }: { profile: CompanyProfile; onDone: () => void }) {
  const { t, locale } = useI18n();
  const refresh = useRefresh();
  const [form, setForm] = useState({
    name: profile.name ?? "",
    legal_name: profile.legal_name ?? "",
    country: profile.country ?? "",
    contact_email: profile.contact_email ?? "",
    contact_phone: profile.contact_phone ?? "",
    website: profile.website ?? "",
    about: profile.about ?? "",
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("company_update_profile", {
        p_workspace_id: profile.id,
        p_profile: form,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("common.saved"));
      refresh();
      onDone();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <Section
      title={t("setup.company.title")}
      description={t("setup.company.description")}
      footer={
        <Button onClick={() => save.mutate()} disabled={save.isPending || !form.name.trim()}>
          {save.isPending && <Loader2 className="animate-spin" />}
          {t("setup.saveNext")}
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="co-name" label={t("setup.company.name")}>
          <Input id="co-name" value={form.name} onChange={set("name")} maxLength={120} dir="auto" />
        </Field>
        <Field id="co-legal" label={t("setup.company.legalName")}>
          <Input
            id="co-legal"
            value={form.legal_name}
            onChange={set("legal_name")}
            maxLength={200}
            dir="auto"
          />
        </Field>
        <Field id="co-email" label={t("setup.company.email")} hint={t("setup.company.emailHint")}>
          <Input
            id="co-email"
            type="email"
            value={form.contact_email}
            onChange={set("contact_email")}
            dir="ltr"
          />
        </Field>
        <Field id="co-phone" label={t("setup.company.phone")}>
          <Input
            id="co-phone"
            value={form.contact_phone}
            onChange={set("contact_phone")}
            maxLength={40}
            dir="ltr"
          />
        </Field>
        <Field
          id="co-country"
          label={t("setup.company.country")}
          hint={t("setup.company.countryHint")}
        >
          <Input
            id="co-country"
            value={form.country}
            onChange={set("country")}
            maxLength={2}
            dir="ltr"
          />
        </Field>
        <Field id="co-web" label={t("setup.company.website")}>
          <Input
            id="co-web"
            value={form.website}
            onChange={set("website")}
            maxLength={300}
            dir="ltr"
          />
        </Field>
      </div>
      <Field id="co-about" label={t("setup.company.about")} hint={t("setup.company.aboutHint")}>
        <Textarea
          id="co-about"
          rows={4}
          value={form.about}
          onChange={set("about")}
          maxLength={4000}
          dir="auto"
        />
      </Field>
    </Section>
  );
}

// ---------------------------------------------------------------------------
function useSaveKit(brandId: string | undefined, onDone: () => void) {
  const { t, locale } = useI18n();
  const { workspaceId } = useWorkspace();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (kit: BrandKit) => {
      const { error } = await supabase.rpc("company_save_brand_kit", {
        p_workspace_id: workspaceId,
        p_brand_id: brandId ?? null,
        p_kit: cleanKit(kit),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("common.saved"));
      refresh();
      onDone();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
}

/** Rows of two text fields (audiences, products). */
function Rows<T extends Record<string, string>>({
  id,
  label,
  rows,
  fields,
  onChange,
  addLabel,
}: {
  id: string;
  label: string;
  rows: T[];
  fields: { key: keyof T & string; placeholder: string }[];
  onChange: (rows: T[]) => void;
  addLabel: string;
}) {
  const { t } = useI18n();
  const empty = Object.fromEntries(fields.map((f) => [f.key, ""])) as T;
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          {fields.map((f, j) => (
            <Input
              key={f.key}
              id={i === 0 && j === 0 ? id : undefined}
              aria-label={`${label} ${i + 1}: ${f.placeholder}`}
              placeholder={f.placeholder}
              value={r[f.key]}
              dir="auto"
              className={j === 0 ? "sm:w-56 sm:flex-none" : "flex-1"}
              onChange={(e) =>
                onChange(rows.map((x, k) => (k === i ? { ...x, [f.key]: e.target.value } : x)))
              }
            />
          ))}
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("setup.removeRow")}
            onClick={() => onChange(rows.filter((_, k) => k !== i))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => onChange([...rows, empty])}
      >
        <Plus />
        {addLabel}
      </Button>
    </div>
  );
}

function BrandStep({
  brandId,
  initial,
  onDone,
}: {
  brandId: string | undefined;
  initial: BrandKit;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [kit, setKit] = useState(initial);
  const save = useSaveKit(brandId, onDone);
  const toggleLang = (l: "en" | "ar", on: boolean) =>
    setKit((k) => {
      const languages = on ? [...new Set([...k.languages, l])] : k.languages.filter((x) => x !== l);
      return {
        ...k,
        languages,
        default_language: languages.includes(k.default_language)
          ? k.default_language
          : (languages[0] ?? "en"),
      };
    });
  return (
    <Section
      title={t("setup.brand.title")}
      description={t("setup.brand.description")}
      footer={
        <Button
          onClick={() => save.mutate(kit)}
          disabled={save.isPending || !kit.name.trim() || kit.languages.length === 0}
        >
          {save.isPending && <Loader2 className="animate-spin" />}
          {t("setup.saveNext")}
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="br-name" label={t("setup.brand.name")}>
          <Input
            id="br-name"
            value={kit.name}
            maxLength={80}
            dir="auto"
            onChange={(e) => setKit({ ...kit, name: e.target.value })}
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <Label>{t("setup.brand.languages")}</Label>
          <div className="flex h-9 items-center gap-4">
            {(["en", "ar"] as const).map((l) => (
              <label key={l} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={kit.languages.includes(l)}
                  onCheckedChange={(v) => toggleLang(l, v === true)}
                />
                {t(`imported.lang.${l}`)}
              </label>
            ))}
          </div>
        </div>
        {kit.languages.length > 1 && (
          <Field id="br-main" label={t("setup.brand.mainLanguage")}>
            <NativeSelect
              id="br-main"
              value={kit.default_language}
              onChange={(e) => setKit({ ...kit, default_language: e.target.value as "en" | "ar" })}
            >
              {kit.languages.map((l) => (
                <option key={l} value={l}>
                  {t(`imported.lang.${l}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
      </div>
      <Rows
        id="br-aud"
        label={t("setup.brand.audiences")}
        rows={kit.audiences}
        fields={[
          { key: "name", placeholder: t("setup.brand.audienceName") },
          { key: "description", placeholder: t("setup.brand.audienceDescription") },
        ]}
        onChange={(audiences) => setKit({ ...kit, audiences })}
        addLabel={t("setup.brand.addAudience")}
      />
      <Rows
        id="br-prod"
        label={t("setup.brand.products")}
        rows={kit.products}
        fields={[
          { key: "name", placeholder: t("setup.brand.productName") },
          { key: "note", placeholder: t("setup.brand.productNote") },
        ]}
        onChange={(products) => setKit({ ...kit, products })}
        addLabel={t("setup.brand.addProduct")}
      />
      <Field id="br-tone" label={t("setup.brand.tone")} hint={t("setup.brand.toneHint")}>
        <Textarea
          id="br-tone"
          rows={3}
          dir="auto"
          value={kit.voice.tone}
          onChange={(e) => setKit({ ...kit, voice: { ...kit.voice, tone: e.target.value } })}
        />
      </Field>
      <Field id="br-dont" label={t("setup.brand.avoid")} hint={t("setup.brand.avoidHint")}>
        <Input
          id="br-dont"
          dir="auto"
          value={kit.voice.dont.join(", ")}
          onChange={(e) =>
            setKit({
              ...kit,
              voice: { ...kit.voice, dont: e.target.value.split(",").map((s) => s.trimStart()) },
            })
          }
        />
      </Field>
    </Section>
  );
}

// ---------------------------------------------------------------------------
function LookStep({
  brandId,
  initial,
  onDone,
}: {
  brandId: string;
  initial: BrandKit;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [kit, setKit] = useState(initial);
  const save = useSaveKit(brandId, onDone);
  const badHex = kit.palette.some((c) => c.hex.trim() && !/^#[0-9a-f]{6}$/i.test(c.hex.trim()));
  return (
    <div className="flex flex-col gap-4">
      <Section title={t("setup.look.logo")} description={t("setup.look.logoHint")}>
        <BrandFiles brandId={brandId} code="LOGO" accept=".png,.jpg,.jpeg,.webp,.svg" images />
      </Section>
      <Section
        title={t("setup.look.colours")}
        description={t("setup.look.coloursHint")}
        footer={
          <Button onClick={() => save.mutate(kit)} disabled={save.isPending || badHex}>
            {save.isPending && <Loader2 className="animate-spin" />}
            {t("setup.saveNext")}
          </Button>
        }
      >
        <div className="flex flex-col gap-2">
          {kit.palette.map((c, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                aria-label={t("setup.look.pick", { n: i + 1 })}
                className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
                value={/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : "#000000"}
                onChange={(e) =>
                  setKit({
                    ...kit,
                    palette: kit.palette.map((x, k) =>
                      k === i ? { ...x, hex: e.target.value.toUpperCase() } : x,
                    ),
                  })
                }
              />
              <Input
                aria-label={t("setup.look.hex", { n: i + 1 })}
                className={cn(
                  "w-28 font-mono",
                  c.hex && !/^#[0-9a-f]{6}$/i.test(c.hex) && "border-destructive",
                )}
                value={c.hex}
                dir="ltr"
                onChange={(e) =>
                  setKit({
                    ...kit,
                    palette: kit.palette.map((x, k) =>
                      k === i ? { ...x, hex: e.target.value } : x,
                    ),
                  })
                }
              />
              <Input
                aria-label={t("setup.look.colourName", { n: i + 1 })}
                placeholder={t("setup.look.colourName", { n: i + 1 })}
                className="w-40"
                dir="auto"
                value={c.name}
                onChange={(e) =>
                  setKit({
                    ...kit,
                    palette: kit.palette.map((x, k) =>
                      k === i ? { ...x, name: e.target.value } : x,
                    ),
                  })
                }
              />
              <Input
                aria-label={t("setup.look.colourUse", { n: i + 1 })}
                placeholder={t("setup.look.colourUsePlaceholder")}
                className="min-w-40 flex-1"
                dir="auto"
                value={c.role}
                onChange={(e) =>
                  setKit({
                    ...kit,
                    palette: kit.palette.map((x, k) =>
                      k === i ? { ...x, role: e.target.value } : x,
                    ),
                  })
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("setup.removeRow")}
                onClick={() => setKit({ ...kit, palette: kit.palette.filter((_, k) => k !== i) })}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() =>
              setKit({ ...kit, palette: [...kit.palette, { name: "", hex: "#", role: "" }] })
            }
          >
            <Plus />
            {t("setup.look.addColour")}
          </Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {(["heading_font", "body_font", "arabic_font"] as const).map((k) => (
            <Field key={k} id={`font-${k}`} label={t(`setup.look.${k}`)}>
              <Input
                id={`font-${k}`}
                dir="ltr"
                value={kit.typography[k]}
                onChange={(e) =>
                  setKit({ ...kit, typography: { ...kit.typography, [k]: e.target.value } })
                }
              />
            </Field>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <Label>{t("setup.look.fontFiles")}</Label>
          <BrandFiles brandId={brandId} code="FONT" accept=".ttf,.otf,.woff,.woff2" />
        </div>
      </Section>
    </div>
  );
}

function ScreensStep({ brandId, onDone }: { brandId: string; onDone: () => void }) {
  const { t } = useI18n();
  return (
    <Section
      title={t("setup.screens.title")}
      description={t("setup.screens.description")}
      footer={<Button onClick={onDone}>{t("setup.next")}</Button>}
    >
      <BrandFiles brandId={brandId} code="SCREEN" accept=".png,.jpg,.jpeg,.webp" images multiple />
    </Section>
  );
}

/** Uploaded brand files of one kind (logo, font, screen) with upload and remove. */
function BrandFiles({
  brandId,
  code,
  accept,
  images = false,
  multiple = false,
}: {
  brandId: string;
  code: "LOGO" | "FONT" | "SCREEN";
  accept: string;
  images?: boolean;
  multiple?: boolean;
}) {
  const { t, locale } = useI18n();
  const { workspaceId } = useWorkspace();
  const files = useBrandFiles(workspaceId, brandId);
  const refresh = useRefresh();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const mine = (files.data ?? []).filter((f) => f.code === code);

  async function onPick(list: FileList | null) {
    if (!list?.length || !workspaceId) return;
    setBusy(true);
    try {
      for (const f of [...list])
        await uploadFile(withType(f), { workspaceId, kind: "brand", brandId, code });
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

  return (
    <div className="flex flex-col gap-3" data-testid={`files-${code}`}>
      {mine.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {mine.map((f) => (
            <li
              key={f.id}
              className="flex w-40 flex-col gap-1 rounded-[14px] border glass-panel p-2 text-xs"
            >
              {images ? <Thumb file={f} /> : <FileText className="size-6 text-muted-foreground" />}
              <span className="truncate" title={f.file_name} dir="auto">
                {f.file_name}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-fit px-2"
                onClick={() => remove.mutate(f.id)}
                disabled={remove.isPending}
              >
                <Trash2 />
                {t("setup.files.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        className="hidden"
        accept={accept}
        multiple={multiple}
        data-testid={`upload-${code}`}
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
        {t(mine.length && !multiple ? "setup.files.replace" : "setup.files.upload")}
      </Button>
    </div>
  );
}

function Thumb({ file }: { file: StoredFile }) {
  const url = useQuery({
    queryKey: ["file-url", file.id],
    staleTime: 10 * 60_000,
    queryFn: () => fileUrl(file.id),
  });
  return (
    <div className="grid aspect-square place-items-center overflow-hidden rounded bg-muted">
      {url.data ? (
        <img src={url.data} alt={file.file_name} className="max-h-full max-w-full object-contain" />
      ) : (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
function VoiceStep({ onDone }: { onDone: () => void }) {
  const { t, locale } = useI18n();
  const { workspaceId } = useWorkspace();
  const status = useSecretStatus(workspaceId, true);
  const refresh = useRefresh();
  const [key, setKey] = useState("");
  const current = status.data?.find((s) => s.kind === "elevenlabs");
  const save = useMutation({
    mutationFn: async (value: string | null) => {
      const { error } = value
        ? await supabase.rpc("company_set_secret", {
            p_workspace_id: workspaceId,
            p_kind: "elevenlabs",
            p_value: value,
          })
        : await supabase.rpc("company_clear_secret", {
            p_workspace_id: workspaceId,
            p_kind: "elevenlabs",
          });
      if (error) throw error;
    },
    onSuccess: (_r, value) => {
      setKey("");
      toast.success(t(value ? "setup.voice.saved" : "setup.voice.removed"));
      refresh();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <Section
      title={t("setup.voice.title")}
      description={t("setup.voice.description")}
      footer={<Button onClick={onDone}>{t("setup.next")}</Button>}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="key-status">
        <KeyRound className="size-4 text-muted-foreground" />
        {current ? (
          <>
            <Badge variant="success">{t("setup.voice.set", { hint: current.hint })}</Badge>
            <span className="text-muted-foreground">
              {new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", {
                dateStyle: "medium",
              }).format(new Date(current.set_at))}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => save.mutate(null)}
              disabled={save.isPending}
            >
              {t("setup.voice.remove")}
            </Button>
          </>
        ) : (
          <span className="text-muted-foreground">{t("setup.voice.none")}</span>
        )}
      </div>
      <Field
        id="el-key"
        label={t(current ? "setup.voice.replace" : "setup.voice.key")}
        hint={t("setup.voice.keyHint")}
      >
        <div className="flex gap-2">
          <Input
            id="el-key"
            type="password"
            autoComplete="off"
            dir="ltr"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <Button
            onClick={() => save.mutate(key.trim())}
            disabled={save.isPending || key.trim().length < 20}
          >
            {t("common.save")}
          </Button>
        </div>
      </Field>
    </Section>
  );
}

// ---------------------------------------------------------------------------
function FinishStep({ profile, hasBrand }: { profile: CompanyProfile; hasBrand: boolean }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const refresh = useRefresh();
  const ready = !!profile.contact_email && hasBrand;
  const finish = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("company_finish_onboarding", {
        p_workspace_id: profile.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("setup.finish.done"));
      refresh();
      navigate("/");
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const items = [
    { ok: !!profile.contact_email, label: t("setup.finish.profile") },
    { ok: hasBrand, label: t("setup.finish.brand") },
  ];
  return (
    <Section
      title={t("setup.finish.title")}
      description={profile.onboarded_at ? t("setup.finish.already") : t("setup.finish.description")}
      footer={
        <Button onClick={() => finish.mutate()} disabled={!ready || finish.isPending}>
          {finish.isPending && <Loader2 className="animate-spin" />}
          {t("setup.finish.button")}
        </Button>
      }
    >
      <ul className="flex flex-col gap-2 text-sm">
        {items.map((i) => (
          <li
            key={i.label}
            className={cn("flex items-center gap-2", !i.ok && "text-muted-foreground")}
          >
            <Check className={cn("size-4", i.ok ? "text-success" : "opacity-30")} />
            {i.label}
          </li>
        ))}
      </ul>
    </Section>
  );
}
