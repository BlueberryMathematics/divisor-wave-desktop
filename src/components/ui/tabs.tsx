import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Switches between views in one place. Arrow keys move between tabs. */
export function Tabs({ className, ...props }: ComponentProps<typeof BaseTabs.Root>) {
  return (
    <BaseTabs.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-3 data-[orientation=vertical]:flex-row", className)}
      {...props}
    />
  );
}

type TabsListProps = ComponentProps<typeof BaseTabs.List> & {
  /** "underline" for page-level navigation, "pill" for compact switchers inside cards. */
  variant?: "underline" | "pill";
};

export function TabsList({ className, variant = "underline", children, ...props }: TabsListProps) {
  return (
    <BaseTabs.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(
        "group/tabs relative z-0 flex shrink-0",
        variant === "underline" &&
          "max-w-full gap-4 overflow-x-auto border-b [scrollbar-width:none] data-[orientation=vertical]:flex-col data-[orientation=vertical]:gap-0.5 data-[orientation=vertical]:border-r data-[orientation=vertical]:border-b-0",
        variant === "pill" &&
          "w-fit gap-0.5 rounded-control bg-surface-sunken p-0.5 glass:bg-ink/8 glass:p-1 glass:shadow-[inset_0_1px_2px_rgb(0_0_0/0.08)] minimal:gap-1 minimal:bg-transparent minimal:p-0",
        className,
      )}
      {...props}
    >
      {children}
      <BaseTabs.Indicator
        className={cn(
          "absolute -z-10 transition-[translate,width,height] duration-250 ease-out",
          variant === "underline" &&
            "bottom-0 left-0 h-0.5 w-(--active-tab-width) translate-x-(--active-tab-left) bg-accent minimal:h-px minimal:bg-ink group-data-[orientation=vertical]/tabs:right-0 group-data-[orientation=vertical]/tabs:left-auto group-data-[orientation=vertical]/tabs:bottom-auto group-data-[orientation=vertical]/tabs:top-0 group-data-[orientation=vertical]/tabs:h-(--active-tab-height) group-data-[orientation=vertical]/tabs:w-0.5 group-data-[orientation=vertical]/tabs:translate-x-0 group-data-[orientation=vertical]/tabs:translate-y-(--active-tab-top)",
          variant === "pill" &&
            "top-0.5 left-0 h-(--active-tab-height) w-(--active-tab-width) translate-x-(--active-tab-left) rounded-control bg-surface-raised shadow-control glass:top-1 glass:bg-white glass:shadow-[0_1px_4px_rgb(0_0_0/0.14)] dark:glass:bg-white/18 minimal:top-0 minimal:bg-surface-sunken minimal:shadow-none",
        )}
      />
    </BaseTabs.List>
  );
}

export function Tab({ className, ...props }: ComponentProps<typeof BaseTabs.Tab>) {
  return (
    <BaseTabs.Tab
      data-slot="tab"
      className={cn(
        "flex items-center gap-1.5 text-sm font-medium whitespace-nowrap text-ink-muted outline-none select-none hover:text-ink focus-visible:outline-2 focus-visible:outline-accent data-active:text-ink data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-4",
        "group-data-[variant=underline]/tabs:py-2 group-data-[orientation=vertical]/tabs:justify-start group-data-[orientation=vertical]/tabs:px-3",
        "group-data-[variant=pill]/tabs:h-7 group-data-[variant=pill]/tabs:rounded-control group-data-[variant=pill]/tabs:px-3 glass:group-data-[variant=pill]/tabs:px-4 minimal:font-normal",
        className,
      )}
      {...props}
    />
  );
}

export function TabsPanel({ className, ...props }: ComponentProps<typeof BaseTabs.Panel>) {
  return (
    <BaseTabs.Panel
      data-slot="tabs-panel"
      className={cn("min-w-0 flex-1 outline-none", className)}
      {...props}
    />
  );
}
