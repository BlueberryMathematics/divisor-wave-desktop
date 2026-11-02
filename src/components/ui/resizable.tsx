import type { ComponentProps } from "react";
import { Group, Panel, Separator, useDefaultLayout } from "react-resizable-panels";
import { cn } from "@/lib/utils";

type ResizableGroupProps = ComponentProps<typeof Group> & {
  /** Remember the layout across launches under this key (localStorage). */
  persistId?: string;
};

/**
 * Panels the user can drag to resize. Sizes: numbers are pixels, strings are percentages
 * (`defaultSize="30%"`, `minSize={180}`). Separators are keyboard-resizable with arrow keys.
 */
export function ResizableGroup({ persistId, className, ...props }: ResizableGroupProps) {
  return persistId ? (
    <PersistedGroup persistId={persistId} className={className} {...props} />
  ) : (
    <Group data-slot="resizable-group" className={cn("size-full", className)} {...props} />
  );
}

function PersistedGroup({ persistId, className, ...props }: ResizableGroupProps & { persistId: string }) {
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: persistId,
    storage: localStorage,
    // Don't store a layout the constraints forced on first render as if the user chose it.
    onlySaveAfterUserInteractions: true,
  });
  return (
    <Group
      data-slot="resizable-group"
      id={persistId}
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
      className={cn("size-full", className)}
      {...props}
    />
  );
}

export function ResizablePanel({ className, ...props }: ComponentProps<typeof Panel>) {
  return <Panel data-slot="resizable-panel" className={cn("min-h-0 min-w-0", className)} {...props} />;
}

/** The drag handle between two panels. `grip` adds a visible handle for discoverability. */
export function ResizableHandle({
  className,
  grip = false,
  ...props
}: ComponentProps<typeof Separator> & { grip?: boolean }) {
  return (
    <Separator
      data-slot="resizable-handle"
      className={cn(
        "group relative flex shrink-0 items-center justify-center bg-line outline-none transition-colors hover:bg-accent focus-visible:bg-accent data-[separator=active]:bg-accent",
        "aria-[orientation=vertical]:w-px aria-[orientation=horizontal]:h-px",
        // A wider invisible hit area than the 1px line.
        "after:absolute aria-[orientation=vertical]:after:inset-y-0 aria-[orientation=vertical]:after:-inset-x-1.5 aria-[orientation=horizontal]:after:inset-x-0 aria-[orientation=horizontal]:after:-inset-y-1.5",
        className,
      )}
      {...props}
    >
      {grip && (
        <span className="z-10 h-6 w-1 rounded-full border bg-surface-raised group-aria-[orientation=horizontal]:h-1 group-aria-[orientation=horizontal]:w-6" />
      )}
    </Separator>
  );
}
