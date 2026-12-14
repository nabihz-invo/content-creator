/** Data for the company setup wizard (P8-T16): profile, brand kit, brand files, ElevenLabs key status. */
import { useQuery } from "@tanstack/react-query";
import type { StoredFile } from "@/lib/files";
import { supabase } from "@/lib/supabase";

export interface CompanyProfile {
  id: string;
  name: string;
  slug: string;
  legal_name: string | null;
  country: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website: string | null;
  about: string | null;
  onboarded_at: string | null;
}

export interface BrandKit {
  name: string;
  languages: ("en" | "ar")[];
  default_language: "en" | "ar";
  audiences: { name: string; description: string }[];
  products: { name: string; note: string }[];
  voice: { tone: string; dont: string[] };
  palette: { name: string; hex: string; role: string }[];
  typography: { heading_font: string; body_font: string; arabic_font: string };
}

export interface BrandRow {
  id: string;
  name: string;
  default_language: string | null;
  brand_settings: Record<string, unknown> | null;
}

export const EMPTY_KIT: BrandKit = {
  name: "",
  languages: ["en"],
  default_language: "en",
  audiences: [],
  products: [],
  voice: { tone: "", dont: [] },
  palette: [],
  typography: { heading_font: "", body_font: "", arabic_font: "" },
};

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The wizard's part of a brand's settings (other keys the team keeps are left alone). */
export function kitFromBrand(b: BrandRow | undefined): BrandKit {
  if (!b) return EMPTY_KIT;
  const s = b.brand_settings ?? {};
  const voice = (s.voice ?? {}) as Record<string, unknown>;
  const type = (s.typography ?? {}) as Record<string, unknown>;
  const langs = arr<string>(s.languages).filter((l): l is "en" | "ar" => l === "en" || l === "ar");
  return {
    name: b.name,
    languages: langs.length ? langs : ["en"],
    default_language: b.default_language === "ar" ? "ar" : "en",
    audiences: arr<Record<string, unknown>>(s.audiences).map((a) => ({
      name: str(a.name),
      description: str(a.description),
    })),
    products: arr<Record<string, unknown>>(s.products).map((p) => ({
      name: str(p.name),
      note: str(p.note),
    })),
    voice: {
      tone: str(voice.tone),
      dont: arr<string>(voice.dont).filter((d) => typeof d === "string"),
    },
    palette: arr<Record<string, unknown>>(s.palette).map((c) => ({
      name: str(c.name),
      hex: str(c.hex),
      role: str(c.role),
    })),
    typography: {
      heading_font: str(type.heading_font),
      body_font: str(type.body_font),
      arabic_font: str(type.arabic_font),
    },
  };
}

/** What is sent to company_save_brand_kit: empty rows dropped. */
export function cleanKit(k: BrandKit): BrandKit {
  return {
    ...k,
    name: k.name.trim(),
    audiences: k.audiences.filter((a) => a.name.trim()),
    products: k.products.filter((p) => p.name.trim()),
    voice: { tone: k.voice.tone.trim(), dont: k.voice.dont.map((d) => d.trim()).filter(Boolean) },
    palette: k.palette.filter((c) => c.hex.trim()).map((c) => ({ ...c, hex: c.hex.trim() })),
  };
}

export function useCompanyProfile(workspaceId: string | null) {
  return useQuery({
    queryKey: ["company-profile", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspaces")
        .select(
          "id, name, slug, legal_name, country, contact_email, contact_phone, website, about, onboarded_at",
        )
        .eq("id", workspaceId!)
        .single();
      if (error) throw error;
      return data as CompanyProfile;
    },
  });
}

export function useCompanyBrands(workspaceId: string | null) {
  return useQuery({
    queryKey: ["company-brands", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("brands")
        .select("id, name, default_language, brand_settings")
        .eq("workspace_id", workspaceId!)
        .is("archived_at", null)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as BrandRow[];
    },
  });
}

export function useBrandFiles(workspaceId: string | null, brandId: string | undefined) {
  return useQuery({
    queryKey: ["brand-files", workspaceId, brandId],
    enabled: !!workspaceId && !!brandId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("files")
        .select(
          "id, workspace_id, brand_id, project_id, kind, code, language, file_name, mime_type, size_bytes, status, expires_at, created_at",
        )
        .eq("workspace_id", workspaceId!)
        .eq("brand_id", brandId!)
        .eq("kind", "brand")
        .eq("status", "ready")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as StoredFile[];
    },
  });
}

export function useSecretStatus(workspaceId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["company-secrets", workspaceId],
    enabled: !!workspaceId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("company_secret_status", {
        p_workspace_id: workspaceId,
      });
      if (error) throw error;
      return (data ?? []) as { kind: string; hint: string; set_at: string }[];
    },
  });
}

/** Browsers often send no type for fonts; the API needs one. */
const BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  pdf: "application/pdf",
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
export function withType(file: File): File {
  if (file.type && file.type !== "application/octet-stream") return file;
  const type = BY_EXT[file.name.split(".").pop()?.toLowerCase() ?? ""];
  return type ? new File([file], file.name, { type }) : file;
}
