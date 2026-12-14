import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, Building2, CalendarDays, CalendarRange, Images, Languages, LogOut, Moon, Sun } from "lucide-react";
import { useMemo } from "react";
import {
  createBrowserRouter,
  Link,
  Navigate,
  Outlet,
  RouterProvider,
  useNavigate,
} from "react-router";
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
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { useWorkspace } from "@/lib/workspace";
import type { MessageKey } from "@/lib/i18n/en";
import { CompanyPostPage } from "./CompanyPostPage";
import { CompanyPostsPage } from "./CompanyPostsPage";
import { SetupPage } from "./setup/SetupPage";
import { CompanyCalendarPage } from "./delivery/CompanyCalendarPage";
import { LibraryPage } from "./library/LibraryPage";
import { MonthPlanPage } from "./plan/MonthPlanPage";
import { SocialPage } from "./social/SocialPage";

/**
 * The CRM for users of a customer company (P8-T15): their posts, each with five plain steps
 * (Idea → Plan → Visuals → Post → Ready). No technical stages, jobs or settings are routed here.
 */
export function CompanyApp() {
  const router = useMemo(
    () =>
      createBrowserRouter([
        {
          path: "/",
          element: <CompanyShell />,
          children: [
            { index: true, element: <CompanyPostsPage /> },
            { path: "posts/:id", element: <CompanyPostPage /> },
            { path: "setup", element: <SetupPage /> },
            { path: "social", element: <SocialPage /> },
            { path: "plan", element: <MonthPlanPage /> },
            { path: "calendar", element: <CompanyCalendarPage /> },
            { path: "library", element: <LibraryPage /> },
            { path: "*", element: <Navigate to="/" replace /> },
          ],
        },
      ]),
    [],
  );
  return <RouterProvider router={router} />;
}

function CompanyShell() {
  const { t, locale, setLocale, dir } = useI18n();
  const { theme, toggle } = useTheme();
  const { signOut, session } = useAuth();
  const { profile, workspaceName, userId, role } = useWorkspace();
  const qc = useQueryClient();
  const navigate = useNavigate();

  async function toggleLanguage() {
    const next = locale === "ar" ? "en" : "ar";
    setLocale(next);
    const { error } = await supabase.from("profiles").update({ locale: next }).eq("id", userId);
    if (!error) void qc.invalidateQueries({ queryKey: ["profile", userId] });
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card/95 px-4 backdrop-blur sm:px-6">
        <Link to="/" className="flex min-w-0 flex-1 items-center gap-2">
          <img src="/favicon.svg" alt="" className="size-7 rounded-lg" />
          <span className="truncate text-sm font-medium">{workspaceName}</span>
        </Link>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/calendar" aria-label={t("companyCalendar.nav")}>
            <CalendarRange />
            <span className="hidden sm:inline">{t("companyCalendar.nav")}</span>
          </Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/plan" aria-label={t("plan.nav")}>
            <CalendarDays />
            <span className="hidden sm:inline">{t("plan.nav")}</span>
          </Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/library" aria-label={t("library.nav")}>
            <Images />
            <span className="hidden sm:inline">{t("library.nav")}</span>
          </Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/social" aria-label={t("social.nav")}>
            <BarChart3 />
            <span className="hidden sm:inline">{t("social.nav")}</span>
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void toggleLanguage()}
          aria-label={t("lang.switch")}
        >
          <Languages />
          <span className="hidden sm:inline">{t("lang.switch")}</span>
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
              <span className="grid size-8 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                {(profile?.display_name ?? session?.user.email ?? "?").slice(0, 1).toUpperCase()}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              <div className="font-medium text-foreground">{profile?.display_name}</div>
              <div>{session?.user.email}</div>
              {role && <div className="mt-1">{t(`role.${role}` as MessageKey)}</div>}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {role === "admin" && (
              <DropdownMenuItem onSelect={() => navigate("/setup")}>
                <Building2 />
                {t("setup.menu")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut />
              {t("auth.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
