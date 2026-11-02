import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible";
import type { ComponentProps } from "react";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";

/** One section that opens and closes. The building block for tool calls, reasoning and the like. */
export const Collapsible = BaseCollapsible.Root;

export function CollapsibleTrigger({
  className,
  children,
  chevron = true,
  ...props
}: ComponentProps<typeof BaseCollapsible.Trigger> & { chevron?: boolean }) {
  return (
    <BaseCollapsible.Trigger
      data-slot="collapsible-trigger"
      className={cn(
        "group/trigger flex items-center gap-1.5 text-left text-sm outline-none focus-visible:outline-2 focus-visible:outline-accent",
        className,
      )}
      {...props}
    >
      {chevron && (
        <ChevronRight className="size-3.5 shrink-0 text-ink-muted transition-transform duration-200 group-data-panel-open/trigger:rotate-90" />
      )}
      {children}
    </BaseCollapsible.Trigger>
  );
}

export function CollapsiblePanel({ className, ...props }: ComponentProps<typeof BaseCollapsible.Panel>) {
  return (
    <BaseCollapsible.Panel
      data-slot="collapsible-panel"
      className={cn(
        "h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0",
        className,
      )}
      {...props}
    />
  );
}
