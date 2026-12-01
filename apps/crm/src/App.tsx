import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { ListSkeleton } from "@/components/States";
import { AdminAuditPage } from "@/features/admin/AdminAuditPage";
import { AdminCompaniesPage } from "@/features/admin/AdminCompaniesPage";
import { AdminCompanyPage } from "@/features/admin/AdminCompanyPage";
import { AdminPaymentsPage } from "@/features/admin/AdminPaymentsPage";
import { AdminPlansPage } from "@/features/admin/AdminPlansPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { BrandDetailPage } from "@/features/brands/BrandDetailPage";
import { BrandsPage } from "@/features/brands/BrandsPage";
import { CalendarPage } from "@/features/calendar/CalendarPage";
import { ClientApp } from "@/features/calendar/ClientApp";
import { CompanyApp } from "@/features/company/CompanyApp";
import { InboxPage } from "@/features/inbox/InboxPage";
import { VisualLibraryPage } from "@/features/library/VisualLibraryPage";
import { MediaLibraryPage } from "@/features/media/MediaLibraryPage";
import { MonitorPage } from "@/features/monitor/MonitorPage";
import { OverviewPage } from "@/features/overview/OverviewPage";
import { ProjectDetailPage } from "@/features/projects/ProjectDetailPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { StudioPage } from "@/features/studio/StudioPage";
import { AuthProvider, useAuth } from "@/lib/auth";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { useWorkspace, WorkspaceProvider } from "@/lib/workspace";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: true },
  },
});

const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: "inbox", element: <InboxPage /> },
      { path: "projects", element: <Navigate to="/inbox" replace /> },
      { path: "projects/:id", element: <ProjectDetailPage /> },
      { path: "brands", element: <BrandsPage /> },
      { path: "brands/:id", element: <BrandDetailPage /> },
      { path: "settings", element: <SettingsPage /> },
      {
        path: "creative",
        element: <StudioPage />,
      },
      { path: "visuals", element: <VisualLibraryPage /> },
      {
        path: "media",
        element: <MediaLibraryPage />,
      },
      { path: "calendar", element: <CalendarPage /> },
      {
        path: "monitor",
        element: <MonitorPage />,
      },
      // P8-T14: platform admin only (each page and every admin RPC checks it)
      { path: "admin", element: <AdminCompaniesPage /> },
      { path: "admin/companies/:id", element: <AdminCompanyPage /> },
      { path: "admin/plans", element: <AdminPlansPage /> },
      { path: "admin/payments", element: <AdminPaymentsPage /> },
      { path: "admin/audit", element: <AdminAuditPage /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

/**
 * Client accounts (P5-T26) get their own app with only the calendar; users of a customer company
 * (P8-T15) the simple company app; AIPHIN's team and the platform admin the full CRM.
 */
function RoleRouter() {
  const { role, loading, workspaceKind, isPlatformAdmin } = useWorkspace();
  if (loading) {
    return (
      <div className="mx-auto max-w-md p-10">
        <ListSkeleton rows={3} />
      </div>
    );
  }
  if (role === "client") return <ClientApp />;
  if (workspaceKind === "customer" && !isPlatformAdmin) return <CompanyApp />;
  return <RouterProvider router={router} />;
}

function Gate() {
  const { session, loading } = useAuth();
  const { dir } = useI18n();
  if (loading) {
    return (
      <div className="mx-auto max-w-md p-10">
        <ListSkeleton rows={3} />
      </div>
    );
  }
  return (
    <>
      {session ? (
        <WorkspaceProvider>
          <RoleRouter />
        </WorkspaceProvider>
      ) : (
        <LoginPage />
      )}
      <Toaster
        position={dir === "rtl" ? "bottom-left" : "bottom-right"}
        dir={dir}
        richColors
        closeButton
      />
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
