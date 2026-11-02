import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { type ComponentProps, createContext, type ReactNode, useContext } from "react";
import { cn } from "@/lib/utils";
import { ScrollArea } from "./scroll-area";
import { Tooltip } from "./tooltip";

const SidebarContext = createContext({ collapsed: false });

/** App navigation column. When `collapsed`, items show icons only and their label as a tooltip. */
export function Sidebar({
  collapsed = false,
  className,
  ...props
}: ComponentProps<"aside"> & { collapsed?: boolean }) {
  return (
    <SidebarContext.Provider value={{ collapsed }}>
      <aside
        data-slot="sidebar"
        data-collapsed={collapsed || undefined}
        className={cn(
          "material-sunken flex h-full shrink-0 flex-col overflow-hidden border-r transition-[width] duration-300 ease-(--ease-smooth)",
          // Glass: a panel floating inside the window, like the macOS sidebar.
          "glass:m-2 glass:h-[calc(100%-1rem)] glass:rounded-surface glass:border glass:border-rim glass:shadow-surface",
          // macOS: the floating panel starts below the traffic lights instead of wrapping them.
          "mac-chrome:glass:mx-1.5 mac-chrome:glass:mb-1.5 mac-chrome:glass:mt-(--titlebar-h) mac-chrome:glass:h-[calc(100%-var(--titlebar-h)-0.375rem)] mac-chrome:glass:rounded-[12px]",
          "minimal:border-r-0 minimal:bg-transparent",
          collapsed
            ? [
                "w-14 glass:w-15",
                // macOS: the traffic lights don't fit a rail, so it starts below the title band.
                "mac-chrome:mt-(--titlebar-h) mac-chrome:h-[calc(100%-var(--titlebar-h))] mac-chrome:border-t mac-chrome:glass:h-[calc(100%-var(--titlebar-h)-0.375rem)] mac-chrome:minimal:border-t-0",
              ]
            : "w-56 glass:w-60 minimal:w-48",
          className,
        )}
        {...props}
      />
    </SidebarContext.Provider>
  );
}

/** Also the window's drag handle, and on macOS it leaves room above for the traffic lights. */
export function SidebarHeader({ className, ...props }: ComponentProps<"div">) {
  const { collapsed } = useContext(SidebarContext);
  return (
    <div
      data-tauri-drag-region
      className={cn(
        // The logo sits on the rail's center line in both states, so it never moves sideways.
        "flex h-14 shrink-0 items-center gap-2 px-3.5 select-none glass:px-[15px] [&>*]:pointer-events-none",
        // Room for the traffic lights above the logo.
        "mac-chrome:h-[calc(3.5rem+var(--titlebar-h))] mac-chrome:pt-(--titlebar-h)",
        "mac-chrome:glass:h-14 mac-chrome:glass:pt-0",
        collapsed && "mac-chrome:h-14 mac-chrome:pt-0",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Text that fades out as the sidebar collapses and back in once it has widened. It stays in the
 * layout, clipped by the sidebar, so icons beside it keep their place through the animation.
 */
export function SidebarLabel({ className, ...props }: ComponentProps<"span">) {
  const { collapsed } = useContext(SidebarContext);
  return (
    <span
      aria-hidden={collapsed || undefined}
      className={cn(
        "truncate whitespace-nowrap transition-opacity",
        collapsed ? "opacity-0 duration-100" : "opacity-100 delay-100 duration-200",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarContent({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <ScrollArea className="flex-1" fade>
      <nav className={cn("flex flex-col gap-4 px-2 py-1", className)}>{children}</nav>
    </ScrollArea>
  );
}

export function SidebarFooter({ className, ...props }: ComponentProps<"div">) {
  const { collapsed } = useContext(SidebarContext);
  return <div className={cn("flex items-center gap-2 p-3", collapsed && "flex-col", className)} {...props} />;
}

export function SidebarGroup({
  label,
  children,
  className,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      {label && (
        <SidebarLabel className="block px-3 pb-1 text-xs font-medium text-ink-muted glass:font-semibold glass:text-ink-muted/80 minimal:text-[10px] minimal:font-normal minimal:tracking-[0.12em] minimal:uppercase">
          {label}
        </SidebarLabel>
      )}
      {children}
    </div>
  );
}

type SidebarItemProps = useRender.ComponentProps<"button"> & {
  icon: ReactNode;
  label: string;
  /** A count or status shown at the end of the row. */
  badge?: ReactNode;
  /** Force the active style. Router links that set aria-current="page" get it automatically. */
  active?: boolean;
};

/**
 * One navigation row. Render it as your router's link:
 * `<SidebarItem render={<Link to="/notes" />} icon={<NotebookPen />} label="Notes" />`.
 */
export function SidebarItem({ render, icon, label, badge, active, className, ...props }: SidebarItemProps) {
  const { collapsed } = useContext(SidebarContext);
  const element = useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(
      {
        className: cn(
          "relative flex h-9 w-full items-center gap-3 rounded-item px-3 text-left text-sm text-ink-muted outline-none hover:bg-surface-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent [&>svg]:size-4 [&>svg]:shrink-0",
          "aria-[current=page]:bg-surface-raised aria-[current=page]:font-medium aria-[current=page]:text-ink aria-[current=page]:shadow-control",
          "data-active:bg-surface-raised data-active:font-medium data-active:text-ink data-active:shadow-control",
          "classic:aria-[current=page]:[&>svg]:text-accent classic:data-active:[&>svg]:text-accent",
          // Glass: bigger glyphs, full-strength labels, a soft tinted selection with no shadow.
          "glass:h-8 glass:text-[13.5px] glass:text-ink glass:hover:bg-ink/6 glass:[&>svg]:size-[18px] glass:aria-[current=page]:bg-ink/10 glass:aria-[current=page]:shadow-none glass:data-active:bg-ink/10 glass:data-active:shadow-none",
          // Minimal: color only, plus a short accent tick on the active row.
          "minimal:h-8 minimal:hover:bg-transparent minimal:aria-[current=page]:bg-transparent minimal:aria-[current=page]:shadow-none minimal:data-active:bg-transparent minimal:data-active:shadow-none",
          "minimal:before:absolute minimal:before:top-1/2 minimal:before:left-0 minimal:before:h-3.5 minimal:before:w-0.5 minimal:before:-translate-y-1/2 minimal:before:rounded-full minimal:before:bg-accent minimal:before:opacity-0 minimal:before:transition-opacity minimal:aria-[current=page]:before:opacity-100 minimal:data-active:before:opacity-100",
          // No collapsed variant: px-3 puts the icon on the rail's center line, so the row only
          // narrows around it and the label is clipped and faded rather than re-laid out.
          className,
        ),
        "aria-label": collapsed ? label : undefined,
        children: (
          <>
            {icon}
            <SidebarLabel className="flex-1">{label}</SidebarLabel>
            {badge != null && <SidebarLabel className="text-xs text-ink-muted">{badge}</SidebarLabel>}
          </>
        ),
        ...(active ? { "data-active": "" } : {}),
      },
      props,
    ),
  });
  // Always wrapped (just disabled when expanded), so toggling doesn't remount the row mid-animation.
  return (
    <Tooltip content={label} side="right" disabled={!collapsed}>
      {element}
    </Tooltip>
  );
}
