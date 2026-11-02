import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { popupStyles } from "./styles";

/**
 * Right-click (or long-press) menu. Fill it with the Menu* items from ./dropdown-menu, which
 * work in both. Desktop users expect one on anything selectable: rows, files, canvas items.
 */
export const ContextMenu = BaseContextMenu.Root;

export function ContextMenuTrigger({ className, ...props }: ComponentProps<typeof BaseContextMenu.Trigger>) {
  return <BaseContextMenu.Trigger data-slot="context-menu-trigger" className={cn(className)} {...props} />;
}

export function ContextMenuContent({ className, ...props }: ComponentProps<typeof BaseContextMenu.Popup>) {
  return (
    <BaseContextMenu.Portal>
      <BaseContextMenu.Positioner className="z-popover outline-none">
        <BaseContextMenu.Popup
          data-slot="context-menu"
          className={cn(popupStyles, "min-w-48", className)}
          {...props}
        />
      </BaseContextMenu.Positioner>
    </BaseContextMenu.Portal>
  );
}
