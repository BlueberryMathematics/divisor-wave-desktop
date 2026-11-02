import { Popover as BasePopover } from "@base-ui/react/popover";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { popupStyles } from "./styles";

/** Non-modal floating panel anchored to a trigger. For a short hint, use Tooltip. */
export const Popover = BasePopover.Root;
export const PopoverTrigger = BasePopover.Trigger;
export const PopoverClose = BasePopover.Close;

type PopoverContentProps = ComponentProps<typeof BasePopover.Popup> &
  Pick<ComponentProps<typeof BasePopover.Positioner>, "side" | "align" | "sideOffset">;

export function PopoverContent({ className, side, align, sideOffset = 6, ...props }: PopoverContentProps) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner
        className="z-popover outline-none"
        side={side}
        align={align}
        sideOffset={sideOffset}
      >
        <BasePopover.Popup
          data-slot="popover"
          className={cn(popupStyles, "w-72 p-4", className)}
          {...props}
        />
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}

export function PopoverTitle({ className, ...props }: ComponentProps<typeof BasePopover.Title>) {
  return <BasePopover.Title className={cn("text-sm font-semibold", className)} {...props} />;
}

export function PopoverDescription({ className, ...props }: ComponentProps<typeof BasePopover.Description>) {
  return <BasePopover.Description className={cn("mt-1 text-sm text-ink-muted", className)} {...props} />;
}
