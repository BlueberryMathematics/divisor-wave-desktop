import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Option<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

/**
 * Pick one of a few options with a sliding thumb: a view mode, a time range, Canvas vs Code.
 * For switching whole panels of content use Tabs; this is just the control.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  size = "md",
  className,
  "aria-label": ariaLabel,
}: {
  options: Option<T>[];
  value: T;
  onValueChange: (value: T) => void;
  size?: "sm" | "md";
  className?: string;
  "aria-label": string;
}) {
  return (
    <BaseTabs.Root value={value} onValueChange={(v) => onValueChange(v as T)}>
      <BaseTabs.List
        aria-label={ariaLabel}
        data-slot="segmented-control"
        className={cn(
          "relative z-0 inline-flex w-fit rounded-control bg-surface-sunken p-0.5",
          "glass:bg-ink/8 glass:p-1 glass:shadow-[inset_0_1px_2px_rgb(0_0_0/0.08)]",
          "minimal:gap-3 minimal:bg-transparent minimal:p-0",
          className,
        )}
      >
        {options.map((o) => (
          <BaseTabs.Tab
            key={o.value}
            value={o.value}
            disabled={o.disabled}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-control px-3 font-medium whitespace-nowrap text-ink-muted outline-none select-none hover:text-ink focus-visible:outline-2 focus-visible:outline-accent data-active:text-ink data-disabled:opacity-50 [&_svg]:size-3.5",
              size === "sm" ? "h-6 text-xs" : "h-7 text-sm",
              "minimal:px-0 minimal:font-normal",
            )}
          >
            {o.label}
          </BaseTabs.Tab>
        ))}
        <BaseTabs.Indicator
          className={cn(
            "absolute top-0.5 left-0 -z-10 h-(--active-tab-height) w-(--active-tab-width) translate-x-(--active-tab-left) rounded-control bg-surface-raised shadow-control transition-[translate,width] duration-250 ease-out",
            "glass:top-1 glass:bg-white glass:shadow-[0_1px_4px_rgb(0_0_0/0.14)] dark:glass:bg-white/18",
            // Minimal: an underline under the active word.
            "minimal:top-auto minimal:bottom-0 minimal:h-px minimal:rounded-none minimal:bg-ink minimal:shadow-none",
          )}
        />
      </BaseTabs.List>
    </BaseTabs.Root>
  );
}
