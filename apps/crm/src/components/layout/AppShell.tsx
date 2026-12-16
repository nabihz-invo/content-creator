import {
  Building2,
  CalendarDays,
  Clapperboard,
  CreditCard,
  Gauge,
  History,
  ImagePlus,
  Images,
  Inbox,
  Layers,
  LayoutDashboard,
  Palette,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { GlassShell, type ShellSection } from "@/components/layout/GlassShell";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { useWorkspace } from "@/lib/workspace";

interface NavItem {
  to: string;
  label: MessageKey;
  icon: LucideIcon;
  end?: boolean;
}

const SECTIONS: { label: MessageKey; items: NavItem[] }[] = [
  {
    label: "nav.section.content",
    items: [
      { to: "/", label: "nav.overview", icon: LayoutDashboard, end: true },
      { to: "/inbox", label: "nav.inbox", icon: Inbox },
      { to: "/brands", label: "nav.brands", icon: Palette },
    ],
  },
  {
    label: "nav.section.production",
    items: [
      { to: "/creative", label: "nav.creative", icon: Clapperboard },
      { to: "/visuals", label: "nav.visuals", icon: ImagePlus },
      { to: "/media", label: "nav.media", icon: Images },
      { to: "/calendar", label: "nav.calendar", icon: CalendarDays },
    ],
  },
  {
    label: "nav.section.system",
    items: [
      { to: "/monitor", label: "nav.monitor", icon: Gauge },
      { to: "/settings", label: "nav.settings", icon: Settings },
    ],
  },
];

// P8-T14: shown only to platform admins (the AIPHIN owner)
const ADMIN_SECTION: { label: MessageKey; items: NavItem[] } = {
  label: "nav.section.platform",
  items: [
    { to: "/admin", label: "nav.admin.companies", icon: Building2, end: true },
    { to: "/admin/plans", label: "nav.admin.plans", icon: Layers },
    { to: "/admin/payments", label: "nav.admin.payments", icon: CreditCard },
    { to: "/admin/audit", label: "nav.admin.audit", icon: History },
  ],
};

export function AppShell() {
  const { t } = useI18n();
  const { workspaceName, role, isPlatformAdmin } = useWorkspace();
  const all = isPlatformAdmin ? [...SECTIONS, ADMIN_SECTION] : SECTIONS;
  const sections: ShellSection[] = all.map((s) => ({
    label: t(s.label),
    items: s.items.map((i) => ({ ...i, label: t(i.label) })),
  }));
  return (
    <GlassShell
      title={t("app.name")}
      subtitle={workspaceName}
      sections={sections}
      roleLabel={role ? t(`role.${role}`) : null}
    />
  );
}
