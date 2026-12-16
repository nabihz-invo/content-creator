import { useCallback, useEffect, useState } from "react";

/**
 * Glass appearance (P8-T36): how frosted the CRM's panels are and what sits behind them.
 * Kept per browser (localStorage), applied as CSS variables on <html> (see index.css).
 */
export type Backdrop = "room" | "ambient" | "plain";
export interface GlassSettings {
  blur: number; // px, 0–40
  opacity: number; // 0.08–0.9
  edge: number; // 0–1, strength of the light edge
  backdrop: Backdrop;
}

export const GLASS_DEFAULTS: GlassSettings = {
  blur: 24,
  opacity: 0.42,
  edge: 0.6,
  backdrop: "room",
};

export const GLASS_PRESETS: { id: "clear" | "frosted" | "solid"; value: Partial<GlassSettings> }[] =
  [
    { id: "clear", value: { blur: 10, opacity: 0.2, edge: 0.8 } },
    { id: "frosted", value: { blur: 24, opacity: 0.42, edge: 0.6 } },
    { id: "solid", value: { blur: 32, opacity: 0.86, edge: 0.35 } },
  ];

const KEY = "cc.glass";
const BACKDROPS: Backdrop[] = ["room", "ambient", "plain"];

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export function normalizeGlass(v: Partial<GlassSettings> | null | undefined): GlassSettings {
  const d = GLASS_DEFAULTS;
  return {
    blur: clamp(v?.blur, 0, 40, d.blur),
    opacity: clamp(v?.opacity, 0.08, 0.9, d.opacity),
    edge: clamp(v?.edge, 0, 1, d.edge),
    backdrop: BACKDROPS.includes(v?.backdrop as Backdrop) ? (v!.backdrop as Backdrop) : d.backdrop,
  };
}

export function loadGlass(): GlassSettings {
  try {
    return normalizeGlass(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return GLASS_DEFAULTS;
  }
}

export function applyGlass(s: GlassSettings) {
  const root = document.documentElement;
  root.style.setProperty("--glass-blur", `${s.blur}px`);
  root.style.setProperty("--glass-opacity", String(s.opacity));
  root.style.setProperty("--glass-edge", String(s.edge));
  root.dataset.backdrop = s.backdrop;
}

export function useGlass() {
  const [glass, setGlass] = useState<GlassSettings>(loadGlass);
  useEffect(() => {
    applyGlass(glass);
    try {
      localStorage.setItem(KEY, JSON.stringify(glass));
    } catch {
      /* ignore */
    }
  }, [glass]);
  const update = useCallback(
    (patch: Partial<GlassSettings>) => setGlass((g) => normalizeGlass({ ...g, ...patch })),
    [],
  );
  const reset = useCallback(() => setGlass(GLASS_DEFAULTS), []);
  return { glass, update, reset };
}
