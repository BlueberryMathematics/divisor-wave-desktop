import type { ComponentProps, ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";

type Role = "user" | "assistant" | "system";

/**
 * One turn in a conversation. The user's turns are bubbles on the right; the assistant's run
 * full width so code and tables have room. `actions` show on hover or keyboard focus, and
 * always on the latest turn (`actionsVisible`).
 */
export function Message({
  from,
  name,
  avatar,
  actions,
  actionsVisible = false,
  children,
  className,
}: {
  /** Who said it. (Not `role`, which would read as an ARIA role.) */
  from: Role;
  name?: ReactNode;
  avatar?: ReactNode;
  actions?: ReactNode;
  actionsVisible?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const user = from === "user";
  return (
    <article
      data-slot="message"
      data-from={from}
      className={cn("group/message flex gap-3", user && "flex-row-reverse", className)}
    >
      {avatar && <div className="pt-0.5">{avatar}</div>}
      <div className={cn("flex min-w-0 flex-col gap-1.5", user ? "max-w-[80%] items-end" : "flex-1")}>
        {name && <div className="text-xs font-medium text-ink-muted">{name}</div>}
        <div
          className={cn(
            "text-sm leading-relaxed text-ink",
            user && [
              "rounded-surface bg-accent/10 px-4 py-2.5 whitespace-pre-wrap",
              // Glass: a filled message bubble. Minimal: no bubble, just the words on the right.
              "glass:rounded-[1.25rem] glass:bg-accent glass:text-accent-ink glass:shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]",
              "minimal:rounded-none minimal:bg-transparent minimal:px-0 minimal:py-0 minimal:text-ink-muted",
            ],
            from === "system" && "text-xs text-ink-muted italic",
          )}
        >
          {children}
        </div>
        {actions && (
          <div
            data-slot="message-actions"
            className={cn(
              "-mx-1 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-focus-within/message:opacity-100 group-hover/message:opacity-100 [@media(hover:none)]:opacity-100",
              actionsVisible && "opacity-100",
            )}
          >
            {actions}
          </div>
        )}
      </div>
    </article>
  );
}

/** "‹ 2 / 3 ›": steps through regenerated or edited versions of a turn. `index` is 0-based. */
export function BranchPicker({
  index,
  count,
  onIndexChange,
  className,
}: {
  index: number;
  count: number;
  onIndexChange: (index: number) => void;
  className?: string;
}) {
  if (count < 2) return null;
  const step =
    "flex size-6 items-center justify-center rounded-control text-ink-muted hover:bg-surface-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5";
  return (
    <div
      data-slot="branch-picker"
      className={cn("flex items-center text-xs text-ink-muted tabular-nums", className)}
    >
      <button
        type="button"
        aria-label="Previous version"
        className={step}
        disabled={index === 0}
        onClick={() => onIndexChange(index - 1)}
      >
        <ChevronLeft />
      </button>
      <span aria-live="polite">
        {index + 1} / {count}
      </span>
      <button
        type="button"
        aria-label="Next version"
        className={step}
        disabled={index === count - 1}
        onClick={() => onIndexChange(index + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}

/** Marks a point in the thread: "Conversation compacted", "Forked from here", a date. */
export function ThreadDivider({ className, children, ...props }: ComponentProps<"div">) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> can't hold the label text
    <div
      role="separator"
      data-slot="thread-divider"
      className={cn(
        "flex items-center gap-3 text-xs text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
