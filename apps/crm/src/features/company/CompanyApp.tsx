import {
  BarChart3,
  Building2,
  CalendarDays,
  CalendarRange,
  Images,
  LayoutGrid,
} from "lucide-react";
import { useMemo } from "react";
import { createBrowserRouter, Navigate, RouterProvider, useNavigate } from "react-router";
import { GlassShell, type ShellSection } from "@/components/layout/GlassShell";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { useWorkspace } from "@/lib/workspace";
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
  const { t } = useI18n();
  const { workspaceName, role } = useWorkspace();
  const navigate = useNavigate();
  const sections: ShellSection[] = [
    {
      label: t("nav.section.yourPages"),
      items: [
        { to: "/", label: t("company.nav.posts"), icon: LayoutGrid, end: true },
        { to: "/calendar", label: t("companyCalendar.nav"), icon: CalendarRange },
        { to: "/plan", label: t("plan.nav"), icon: CalendarDays },
        { to: "/library", label: t("library.nav"), icon: Images },
        { to: "/social", label: t("social.nav"), icon: BarChart3 },
      ],
    },
  ];
  return (
    <GlassShell
      title={workspaceName ?? t("app.name")}
      sections={sections}
      wide={false}
      roleLabel={role ? t(`role.${role}` as MessageKey) : null}
      menuItems={
        role === "admin" && (
          <DropdownMenuItem onSelect={() => navigate("/setup")}>
            <Building2 />
            {t("setup.menu")}
          </DropdownMenuItem>
        )
      }
    />
  );
}
