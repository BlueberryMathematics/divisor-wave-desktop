import { Toolbar as BaseToolbar } from "@base-ui/react/toolbar";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A row of controls that's one tab stop: Tab enters it, arrow keys move inside it. Wrap other
 * components with `render`: `<ToolbarButton render={<IconButton label="Bold" icon={<Bold />} />} />`.
 */
export function Toolbar({ className, ...props }: ComponentProps<typeof BaseToolbar.Root>) {
  return (
    <BaseToolbar.Root
      data-slot="toolbar"
      className={cn(
        "flex items-center gap-0.5 rounded-popup border material p-1 shadow-surface data-[orientation=vertical]:flex-col",
        className,
      )}
      {...props}
    />
  );
}

export function ToolbarButton({ className, ...props }: ComponentProps<typeof BaseToolbar.Button>) {
  return (
    <BaseToolbar.Button
      data-slot="toolbar-button"
      className={cn(
        "flex h-7 min-w-7 items-center justify-center gap-1.5 rounded-item px-1.5 text-sm text-ink-muted hover:bg-surface-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-accent data-pressed:bg-surface-sunken data-pressed:text-ink data-disabled:opacity-50 [&_svg]:size-4",
        className,
      )}
      {...props}
    />
  );
}

export const ToolbarGroup = BaseToolbar.Group;

export function ToolbarSeparator({ className, ...props }: ComponentProps<typeof BaseToolbar.Separator>) {
  return (
    <BaseToolbar.Separator
      className={cn(
        "mx-1 h-4 w-px bg-line data-[orientation=horizontal]:mx-0 data-[orientation=horizontal]:my-1 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-4",
        className,
      )}
      {...props}
    />
  );
}
