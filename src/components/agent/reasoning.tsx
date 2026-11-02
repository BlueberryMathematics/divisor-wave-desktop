import { type ReactNode, useEffect, useRef, useState } from "react";
import { Sparkles } from "@/components/icons";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Shimmer } from "@/components/ui/shimmer";
import { cn } from "@/lib/utils";
import { formatDuration } from "./format";

/**
 * The model's thinking. Opens while it streams ("Thinking…" shimmers), folds itself away when
 * the answer starts ("Thought for 12s"), and stays however the user left it once they've
 * toggled it by hand.
 */
export function Reasoning({
  streaming,
  durationMs,
  children,
  className,
}: {
  streaming: boolean;
  durationMs?: number;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(streaming);
  const touched = useRef(false);
  const tail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!touched.current) setOpen(streaming);
  }, [streaming]);

  // Keep the newest thought in view while it streams.
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow every content change
  useEffect(() => {
    if (streaming && tail.current) tail.current.scrollTop = tail.current.scrollHeight;
  }, [children, streaming]);

  return (
    <Collapsible
      open={open}
      onOpenChange={(o) => {
        touched.current = true;
        setOpen(o);
      }}
      className={cn("flex flex-col gap-2", className)}
    >
      <CollapsibleTrigger className="w-fit text-ink-muted hover:text-ink">
        <Sparkles className="size-3.5" />
        {streaming ? (
          <Shimmer>Thinking…</Shimmer>
        ) : (
          <span>{durationMs != null ? `Thought for ${formatDuration(durationMs)}` : "Thoughts"}</span>
        )}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div
          ref={tail}
          className={cn(
            "ml-1.5 border-l-2 pl-4 text-sm leading-relaxed whitespace-pre-wrap text-ink-muted",
            "glass:border-ink/12 minimal:border-l",
            streaming &&
              "max-h-48 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_2rem)]",
          )}
        >
          {children}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
