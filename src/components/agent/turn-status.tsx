import type { ReactNode } from "react";
import { RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { cn } from "@/lib/utils";

/** Three bouncing dots, for the gap before the first token arrives. */
export function TypingIndicator({
  className,
  label = "Assistant is typing",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <span
      role="status"
      aria-label={label}
      data-slot="typing-indicator"
      className={cn("inline-flex h-5 items-center gap-1", className)}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 rounded-full bg-ink-muted"
          style={{ animation: "typing-dot 1.2s ease-in-out infinite", animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </span>
  );
}

/** A turn that failed, with the retry right there instead of somewhere else on screen. */
export function TurnError({
  title = "The response failed",
  children,
  onRetry,
}: {
  title?: ReactNode;
  children?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <Callout
      tone="bad"
      title={title}
      action={
        onRetry && (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            <RotateCcw /> Retry
          </Button>
        )
      }
    >
      {children}
    </Callout>
  );
}

/** Shown after a turn the user stopped early. */
export function TurnStopped({ children = "Stopped." }: { children?: ReactNode }) {
  return <p className="text-sm text-ink-muted italic">{children}</p>;
}

/** An answer cut off by the output limit, with a way to keep going. */
export function ContinueBar({
  onContinue,
  children = "The answer hit the length limit.",
}: {
  onContinue: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-surface border border-dashed px-3 py-2 text-sm text-ink-muted glass:border-rim minimal:rounded-none minimal:border-x-0">
      <span>{children}</span>
      <Button size="sm" variant="ghost" onClick={onContinue}>
        Continue
      </Button>
    </div>
  );
}
