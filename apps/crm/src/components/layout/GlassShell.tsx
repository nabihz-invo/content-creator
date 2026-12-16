import { useQueryClient } from "@tanstack/react-query";
import {
  Languages,
  Layers,
  LogOut,
  Menu,
  Moon,
  RotateCcw,
  Settings2,
  Sun,
  X,
  type LucideIcon,
} from "lucide-react";
import { Dialog as DialogPrimitive, Popover } from "radix-ui";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth";
import {
  GLASS_PRESETS,
  useGlass,
  type Backdrop as BackdropMode,
  type GlassSettings,
} from "@/lib/glass";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";

/**
 * The glass layout shared by the team CRM, the company app and the client app (P8-T36):
 * a floating top bar, an icon rail with every page (large screens), the page on a frosted sheet,
 * and a dock at the bottom with the pages of the section you are in.
 */
export interface ShellNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}
export interface ShellSection {
  label: string;
  items: ShellNavItem[];
}

function matchesPath(pathname: string, item: ShellNavItem) {
  if (item.to === "/") return pathname === "/";
  return pathname === item.to || pathname.startsWith(item.to + "/");
}

/** The section of the current page (longest matching link); the first one otherwise. */
function currentSection(sections: ShellSection[], pathname: string) {
  let best = 0;
  let len = -1;
  sections.forEach((s, i) =>
    s.items.forEach((item) => {
      if (matchesPath(pathname, item) && item.to.length > len) {
        best = i;
        len = item.to.length;
      }
    }),
  );
  return sections[best];
}

export function Backdrop({ mode }: { mode: BackdropMode }) {
  const [failed, setFailed] = useState(false);
  const shown = mode === "room" && failed ? "ambient" : mode;
  return (
    <div className="backdrop" aria-hidden="true">
      {shown === "room" && (
        <img src="/backdrops/room.jpg" alt="" decoding="async" onError={() => setFailed(true)} />
      )}
      {shown === "ambient" && <div className="backdrop-ambient" />}
      {shown !== "plain" && <div className="backdrop-shade" />}
    </div>
  );
}

function BrandMark({ title, subtitle }: { title: string; subtitle?: string | null }) {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-2.5 rounded-lg">
      <span className="grid size-[30px] shrink-0 place-items-center rounded-[9px] bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,.25)]">
        <Layers className="size-[17px]" strokeWidth={1.7} aria-hidden="true" />
      </span>
      <strong className="truncate text-sm font-semibold tracking-[-0.025em] rtl:tracking-normal">
        {title}
      </strong>
      {subtitle && (
        <>
          <span className="mx-1 hidden h-4 w-px shrink-0 bg-border sm:block" aria-hidden="true" />
          <span className="hidden truncate text-xs text-muted-foreground sm:block">{subtitle}</span>
        </>
      )}
    </Link>
  );
}

function Rail({ sections }: { sections: ShellSection[] }) {
  const { t } = useI18n();
  return (
    <nav
      className="glass sticky top-[96px] mt-12 hidden w-[54px] shrink-0 flex-col items-center gap-1.5 rounded-[27px] p-[7px] lg:flex"
      aria-label={t("nav.quick")}
    >
      {sections.map((section, si) => (
        <Fragment key={section.label}>
          {si > 0 && <span className="my-1 h-px w-5 bg-border" aria-hidden="true" />}
          {section.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={label}
              className={({ isActive }) =>
                cn(
                  "rail-link relative grid size-10 place-items-center rounded-full text-foreground/65 transition-[background,color,box-shadow] duration-200 outline-none hover:bg-[color-mix(in_srgb,var(--card)_35%,transparent)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  isActive &&
                    "bg-[color-mix(in_srgb,var(--card)_78%,transparent)] text-foreground shadow-[0_3px_10px_-2px_var(--glass-shadow)] dark:bg-white/14",
                )
              }
            >
              <Icon className="size-[18px]" strokeWidth={1.7} aria-hidden="true" />
              <span
                className="rail-tip glass-pop z-40 rounded-lg px-2.5 py-1 text-xs font-medium text-popover-foreground"
                aria-hidden="true"
              >
                {label}
              </span>
            </NavLink>
          ))}
        </Fragment>
      ))}
    </nav>
  );
}

/** The current section's pages; a pill slides to the open one. */
function Dock({ section }: { section: ShellSection }) {
  const { pathname } = useLocation();
  const { locale } = useI18n();
  const ref = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current?.querySelector<HTMLElement>('[aria-current="page"]');
      setPill(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [pathname, section, locale]);

  return (
    <nav
      ref={ref}
      aria-label={section.label}
      className="glass tabs-scroll fixed inset-x-3 bottom-3 z-30 flex gap-1 rounded-[18px] p-1.5 sm:inset-x-auto sm:start-1/2 sm:bottom-5 sm:rounded-full sm:ltr:-translate-x-1/2 sm:rtl:translate-x-1/2 lg:ms-[35px]"
    >
      {pill && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 rounded-[13px] bg-[color-mix(in_srgb,var(--card)_92%,transparent)] shadow-[0_3px_9px_-3px_var(--glass-shadow)] transition-[left,width] duration-[420ms] ease-[cubic-bezier(.22,1,.36,1)] sm:rounded-full dark:bg-white/16"
          style={{ left: pill.x, width: pill.w }}
        />
      )}
      {section.items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              "relative z-10 flex flex-1 items-center justify-center gap-2 rounded-[13px] px-3 py-2.5 text-xs whitespace-nowrap text-foreground/70 transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:flex-none sm:rounded-full sm:px-4",
              isActive && "font-medium text-foreground",
            )
          }
        >
          <Icon className="size-[15px] shrink-0" strokeWidth={1.7} aria-hidden="true" />
          <span className="max-sm:sr-only">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function Range({
  label,
  value,
  shown,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  shown: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs">
        {label}
        <output className="num text-[11px] text-muted-foreground">{shown}</output>
      </span>
      <input
        type="range"
        className="mt-2 h-4 w-full cursor-pointer accent-primary"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function GlassControl({
  glass,
  update,
  reset,
}: {
  glass: GlassSettings;
  update: (p: Partial<GlassSettings>) => void;
  reset: () => void;
}) {
  const { t, dir } = useI18n();
  const segment =
    "flex-1 rounded-[7px] py-1.5 text-[11px] transition-colors hover:bg-[color-mix(in_srgb,var(--card)_40%,transparent)] aria-pressed:bg-card aria-pressed:font-medium aria-pressed:shadow-[0_2px_5px_-2px_var(--glass-shadow)]";
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="sm" aria-label={t("glass.adjust")}>
          <Settings2 />
          <span className="hidden md:inline">{t("glass.adjust")}</span>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={14}
          collisionPadding={8}
          dir={dir}
          className="glass-pop pop-in z-50 max-h-[calc(100dvh-96px)] w-[300px] overflow-y-auto rounded-[22px] p-5 text-popover-foreground outline-none"
          aria-label={t("glass.title")}
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[17px] font-medium tracking-[-0.03em] rtl:tracking-normal">
              <Settings2 className="size-[18px]" aria-hidden="true" />
              {t("glass.title")}
            </h2>
            <Popover.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 rounded-full"
                aria-label={t("common.close")}
              >
                <X />
              </Button>
            </Popover.Close>
          </div>
          <p className="mt-1.5 mb-4 text-[11px] text-muted-foreground">{t("glass.hint")}</p>

          <div
            className="glass mb-4 grid h-[84px] place-items-center rounded-[14px] text-xs"
            aria-hidden="true"
          >
            <span className="flex items-center gap-2">
              <Layers className="size-6" strokeWidth={1.1} />
              {t("glass.preview")}
            </span>
          </div>

          <div className="mb-4 flex gap-1.5">
            {GLASS_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => update(p.value)}
                className="flex-1 rounded-[8px] border py-1.5 text-[11px] transition-colors hover:bg-[color-mix(in_srgb,var(--card)_45%,transparent)]"
              >
                {t(`glass.preset.${p.id}`)}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-4">
            <Range
              label={t("glass.blur")}
              value={glass.blur}
              shown={`${Math.round(glass.blur)} px`}
              min={0}
              max={40}
              step={1}
              onChange={(blur) => update({ blur })}
            />
            <Range
              label={t("glass.opacity")}
              value={glass.opacity}
              shown={`${Math.round(glass.opacity * 100)}%`}
              min={0.08}
              max={0.9}
              step={0.01}
              onChange={(opacity) => update({ opacity })}
            />
            <Range
              label={t("glass.edge")}
              value={glass.edge}
              shown={`${Math.round(glass.edge * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              onChange={(edge) => update({ edge })}
            />
          </div>

          <div className="mt-5 text-xs">{t("glass.backdrop")}</div>
          <div
            className="mt-2 flex gap-1 rounded-[10px] bg-muted p-1"
            role="group"
            aria-label={t("glass.backdrop")}
          >
            {(["room", "ambient", "plain"] as const).map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={glass.backdrop === b}
                onClick={() => update({ backdrop: b })}
                className={segment}
              >
                {t(`glass.backdrop.${b}`)}
              </button>
            ))}
          </div>

          <Button variant="outline" size="sm" className="mt-5 w-full" onClick={reset}>
            <RotateCcw />
            {t("glass.reset")}
          </Button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function GlassShell({
  title,
  subtitle,
  sections = [],
  roleLabel,
  menuItems,
  wide = true,
}: {
  title: string;
  subtitle?: string | null;
  sections?: ShellSection[];
  roleLabel?: string | null;
  /** Extra items for the account menu, above "Sign out". */
  menuItems?: ReactNode;
  /** Wide pages (team CRM); the company app reads better a little narrower. */
  wide?: boolean;
}) {
  const { t, locale, setLocale, dir } = useI18n();
  const { theme, toggle } = useTheme();
  const { signOut, session } = useAuth();
  const { profile, userId } = useWorkspace();
  const { glass, update, reset } = useGlass();
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const section = sections.length ? currentSection(sections, pathname) : undefined;
  const hasNav = sections.some((s) => s.items.length > 0);

  useEffect(() => setMenuOpen(false), [pathname]);

  // The language is a profile preference, so it follows the user across devices.
  async function toggleLanguage() {
    const next = locale === "ar" ? "en" : "ar";
    setLocale(next);
    const { error } = await supabase.from("profiles").update({ locale: next }).eq("id", userId);
    if (!error) void qc.invalidateQueries({ queryKey: ["profile", userId] });
  }

  const initial = (profile?.display_name ?? session?.user.email ?? "?").slice(0, 1).toUpperCase();

  return (
    <div className="relative isolate min-h-dvh px-2.5 pt-2.5 pb-6 sm:px-5 sm:pt-4 lg:px-7">
      <Backdrop mode={glass.backdrop} />
      <div className={cn("relative mx-auto w-full", wide ? "max-w-[1480px]" : "max-w-6xl")}>
        <header className="glass sticky top-2.5 z-30 flex h-14 items-center gap-1.5 rounded-[18px] px-2.5 sm:top-4 sm:h-[62px] sm:rounded-[20px] sm:px-5">
          {hasNav && (
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label={t("nav.menu")}
            >
              <Menu />
            </Button>
          )}
          <BrandMark title={title} subtitle={subtitle} />
          <div className="ms-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
            <GlassControl glass={glass} update={update} reset={reset} />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void toggleLanguage()}
              aria-label={t("lang.switch")}
            >
              <Languages />
              <span className="hidden xl:inline">{t("lang.switch")}</span>
            </Button>
            <Button variant="ghost" size="icon" onClick={toggle} aria-label={t("theme.toggle")}>
              {theme === "dark" ? <Sun /> : <Moon />}
            </Button>
            <DropdownMenu dir={dir}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-full"
                  aria-label={session?.user.email ?? "account"}
                >
                  <span className="grid size-[30px] place-items-center rounded-full bg-secondary font-serif text-[13px] font-semibold text-secondary-foreground shadow-[inset_0_0_0_1px_var(--line)]">
                    {initial}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  <div className="font-medium text-foreground">{profile?.display_name}</div>
                  <div>{session?.user.email}</div>
                  {roleLabel && <div className="mt-1">{roleLabel}</div>}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {menuItems}
                <DropdownMenuItem onSelect={() => void signOut()}>
                  <LogOut />
                  {t("auth.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <div className="mt-3 flex items-start gap-4 sm:mt-[18px]">
          {hasNav && <Rail sections={sections} />}
          <main
            className={cn(
              "glass min-w-0 flex-1 rounded-[22px] px-3.5 pt-5 sm:rounded-[28px] sm:px-7 sm:pt-8 lg:px-9",
              section && section.items.length > 1 ? "pb-28" : "pb-8",
            )}
          >
            <div key={pathname} className="reveal">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      {section && section.items.length > 1 && <Dock section={section} />}

      {hasNav && (
        <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px] lg:hidden" />
            <DialogPrimitive.Content
              className={cn(
                "glass-pop pop-in fixed top-2.5 bottom-2.5 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto rounded-[22px] p-3 lg:hidden",
                dir === "rtl" ? "right-2.5" : "left-2.5",
              )}
              aria-describedby={undefined}
            >
              <DialogPrimitive.Title className="sr-only">{t("nav.menu")}</DialogPrimitive.Title>
              <div className="px-2 pt-1.5 pb-4">
                <BrandMark title={title} />
              </div>
              <nav className="flex flex-col gap-5" aria-label={t("nav.menu")}>
                {sections.map((s) => (
                  <div key={s.label}>
                    <div className="mb-1.5 px-3 text-[11px] font-medium text-muted-foreground">
                      {s.label}
                    </div>
                    <ul className="flex flex-col gap-0.5">
                      {s.items.map(({ to, label, icon: Icon, end }) => (
                        <li key={to}>
                          <NavLink
                            to={to}
                            end={end}
                            className={({ isActive }) =>
                              cn(
                                "flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-sm transition-colors hover:bg-[color-mix(in_srgb,var(--card)_50%,transparent)]",
                                isActive &&
                                  "bg-[color-mix(in_srgb,var(--card)_85%,transparent)] font-medium shadow-[0_2px_8px_-3px_var(--glass-shadow)] dark:bg-white/12",
                              )
                            }
                          >
                            <Icon className="size-4 shrink-0" strokeWidth={1.7} />
                            {label}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}
    </div>
  );
}
