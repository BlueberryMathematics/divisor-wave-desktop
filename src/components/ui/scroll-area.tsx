import { ScrollArea as BaseScrollArea } from "@base-ui/react/scroll-area";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type ScrollAreaProps = ComponentProps<typeof BaseScrollArea.Root> & {
  orientation?: "vertical" | "horizontal" | "both";
  /** Fade the edges that have more content past them. */
  fade?: boolean;
};

function Scrollbar({ orientation }: { orientation: "vertical" | "horizontal" }) {
  return (
    <BaseScrollArea.Scrollbar
      orientation={orientation}
      className="m-0.5 flex touch-none rounded-full p-px opacity-0 transition-opacity duration-200 select-none data-hovering:opacity-100 data-scrolling:opacity-100 data-scrolling:duration-0 data-[orientation=horizontal]:h-2 data-[orientation=vertical]:w-2"
    >
      <BaseScrollArea.Thumb className="flex-1 rounded-full bg-ink/30 hover:bg-ink/45" />
    </BaseScrollArea.Scrollbar>
  );
}

/**
 * Scrolling region with thin overlay scrollbars that appear on hover or scroll, the same on every
 * OS (WebView2 on Windows otherwise draws chunky classic ones). Give it a height.
 */
export function ScrollArea({
  className,
  children,
  orientation = "vertical",
  fade = false,
  ...props
}: ScrollAreaProps) {
  return (
    <BaseScrollArea.Root
      data-slot="scroll-area"
      className={cn("relative min-h-0 overflow-hidden", className)}
      {...props}
    >
      <BaseScrollArea.Viewport
        className={cn(
          "size-full overscroll-none rounded-[inherit] outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
          fade &&
            "[--fade:1.5rem] data-overflow-y-start:[mask-image:linear-gradient(to_bottom,transparent,black_var(--fade))] data-overflow-y-end:[mask-image:linear-gradient(to_top,transparent,black_var(--fade))] data-overflow-y-start:data-overflow-y-end:[mask-image:linear-gradient(to_bottom,transparent,black_var(--fade),black_calc(100%-var(--fade)),transparent)]",
        )}
      >
        {children}
      </BaseScrollArea.Viewport>
      {orientation !== "horizontal" && <Scrollbar orientation="vertical" />}
      {orientation !== "vertical" && <Scrollbar orientation="horizontal" />}
      <BaseScrollArea.Corner />
    </BaseScrollArea.Root>
  );
}
