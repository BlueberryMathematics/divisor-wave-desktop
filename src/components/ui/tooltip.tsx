import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatKeys } from "./kbd";

/** Mount once near the root so neighbouring tooltips open instantly after the first. */
export function TooltipProvider({ delay = 500, ...props }: ComponentProps<typeof BaseTooltip.Provider>) {
  return <BaseTooltip.Provider delay={delay} {...props} />;
}

type TooltipProps = {
  /** The element that shows the tooltip; must accept a ref and props (a button, usually). */
  children: ReactElement;
  content: ReactNode;
  /** Keyboard shortcut shown after the text, e.g. "mod+s". */
  shortcut?: string;
  side?: ComponentProps<typeof BaseTooltip.Positioner>["side"];
  className?: string;
  /** Keeps the tooltip mounted but silent, so toggling it doesn't remount the trigger. */
  disabled?: boolean;
};

/** A short label on hover or focus. Never put anything interactive in it; use Popover for that. */
export function Tooltip({ children, content, shortcut, side = "top", className, disabled }: TooltipProps) {
  return (
    <BaseTooltip.Root disabled={disabled}>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={6} className="z-popover">
          <BaseTooltip.Popup
            data-slot="tooltip"
            className={cn(
              "pop flex items-center gap-2 rounded-control bg-ink px-2.5 py-1 text-xs text-surface shadow-popover",
              // Glass surfaces are translucent, so the inverted ink-on-surface look would show through.
              "glass:material glass:border glass:border-rim glass:py-1.5 glass:text-ink minimal:rounded-sm",
              className,
            )}
          >
            {content}
            {shortcut && (
              <span className="text-surface/60 glass:text-ink-muted">{formatKeys(shortcut).join(" ")}</span>
            )}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
