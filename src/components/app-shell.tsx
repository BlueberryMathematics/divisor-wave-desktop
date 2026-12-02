import { Link, Outlet } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { appConfig } from "@/app.config";
import { AppIcon } from "@/components/app-icon";
import { TitlebarWaves } from "@/components/titlebar-waves";
import { cn } from "@/lib/utils";
import { AppearanceButton } from "@/components/appearance-picker";
import { BackendBadge } from "@/components/backend-badge";
import {
  Activity,
  Brain,
  CheckCircle2,
  Code2,
  FileCode,
  FileSearch,
  FileText,
  Gauge,
  Globe,
  ImageIcon,
  LayoutDashboard,
  type LucideIcon,
  MessageSquare,
  NotebookPen,
  PanelLeft,
  PanelRight,
  Settings,
  Shapes,
  Sparkle,
  Sparkles,
} from "@/components/icons";
import { GlobalShortcuts } from "@/components/shortcuts";
import { IconButton } from "@/components/ui/icon-button";
import { InspectorHost, useInspector } from "@/components/ui/inspector";
import { PageHeader } from "@/components/ui/page-header";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarItem,
  SidebarLabel,
} from "@/components/ui/sidebar";
import { WindowControls } from "@/components/window-controls";
import { shortcutKeys } from "@/lib/shortcuts";
import { useSettings } from "@/stores/settings";

const NAV: { to: string; label: string; icon: LucideIcon; exact?: boolean }[] = [
  { to: "/", label: "Plot", icon: Activity },
  { to: "/gallery", label: "Gallery", icon: ImageIcon },
  { to: "/functions", label: "Functions", icon: FileCode },
  // /lab stays exact so it isn't lit up alongside /lab/formulas.
  { to: "/lab", label: "Lab", icon: Brain, exact: true },
  { to: "/lab/formulas", label: "Formulas", icon: FileSearch },
  { to: "/identities", label: "Identities", icon: CheckCircle2 },
  { to: "/lab/oeis", label: "OEIS", icon: Globe },
  { to: "/papers", label: "Papers", icon: FileText },
  { to: "/green", label: "Green's theorem", icon: Sparkle },
  { to: "/transpile", label: "Transpiler", icon: Code2 },
  { to: "/chat", label: "Chat", icon: MessageSquare },
  { to: "/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/notes", label: "Notes", icon: NotebookPen },
  { to: "/jobs", label: "Jobs", icon: Gauge },
  { to: "/settings", label: "Settings", icon: Settings },
  // Dev tools, left out of release builds (see routes/ui.tsx and routes/prototype.tsx).
  ...(import.meta.env.DEV
    ? [
        { to: "/ui", label: "Components", icon: Shapes },
        { to: "/prototype", label: "Prototype", icon: Sparkles },
      ]
    : []),
];

const ROUTES = NAV.map((n) => n.to);

const chrome = typeof document !== "undefined" ? document.documentElement.dataset.titlebar : undefined;

export function AppShell() {
  const collapsed = useSettings((s) => s.sidebarCollapsed);
  const toggleSidebar = useSettings((s) => s.toggleSidebar);
  const inspectorOpen = useSettings((s) => s.inspectorOpen);
  const toggleInspector = useSettings((s) => s.toggleInspector);
  const hasInspector = useInspector((s) => s.count > 0);

  return (
    <div className="relative flex h-full">
      {/* The title bar band: drag the window from anywhere along the top. */}
      <div
        data-tauri-drag-region
        className="absolute inset-x-0 top-0 z-sticky flex h-(--titlebar-h) justify-end"
      >
        {/* Content scrolling up blurs and fades into the waves. */}
        <div className="titlebar-fade pointer-events-none absolute hidden mac-chrome:block inset-x-0 top-0 h-[calc(var(--titlebar-h)+1.5rem)]" />
        <TitlebarWaves />
        {hasInspector && (
          <IconButton
            size="sm"
            className="relative z-10 my-auto mr-2"
            label={inspectorOpen ? "Hide inspector" : "Show inspector"}
            shortcut={shortcutKeys("toggle-inspector")}
            icon={<PanelRight />}
            onClick={toggleInspector}
          />
        )}
        {chrome === "custom" && <WindowControls />}
      </div>
      <GlobalShortcuts routes={ROUTES} />
      <Sidebar collapsed={collapsed}>
        <SidebarHeader>
          <AppIcon className="size-7 shrink-0" />
          <SidebarLabel className="text-sm font-semibold">{appConfig.name}</SidebarLabel>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            {NAV.map(({ to, label, icon: Icon, exact }) => (
              <SidebarItem
                key={to}
                render={<Link to={to} activeOptions={{ exact: exact ?? to === "/" }} />}
                icon={<Icon />}
                label={label}
              />
            ))}
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <BackendBadge compact={collapsed} />
          <AppearanceButton className={collapsed ? "size-8" : "ml-auto size-8"} />
          <IconButton
            className="size-8"
            label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            shortcut={shortcutKeys("toggle-sidebar")}
            icon={<PanelLeft />}
            onClick={toggleSidebar}
          />
        </SidebarFooter>
      </Sidebar>
      <div className="flex min-w-0 flex-1 flex-col pt-(--titlebar-h)">
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <InspectorHost />
    </div>
  );
}

export function Page({
  title,
  description,
  actions,
  fill,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Fill the whole content area; children marked `shrink!` take the leftover height. */
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("mx-auto flex flex-col gap-6 px-8 py-8", fill ? "h-full min-h-0 *:shrink-0" : "max-w-5xl")}
    >
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </div>
  );
}
