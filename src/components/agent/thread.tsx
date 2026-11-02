import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown } from "@/components/icons";
import { cn } from "@/lib/utils";

const NEAR_BOTTOM_PX = 24;

/**
 * Follows new content at the bottom of a scroller, the way a chat should: it keeps up while
 * you're at the bottom, lets go the moment you scroll up, and picks up again when you return.
 * Put `ref` on the scroller; its first child is watched for growth.
 */
export function useStickToBottom<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const stick = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const near = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
      stick.current = near;
      setAtBottom(near);
    };
    // A wheel or swipe upward is intent: stop following even before the position changes.
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY < 0) stick.current = false;
    };
    const follow = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    if (el.firstElementChild) follow.observe(el.firstElementChild);
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchmove", onWheel as unknown as EventListener, { passive: true });
    return () => {
      follow.disconnect();
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onWheel as unknown as EventListener);
    };
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = ref.current;
    if (!el) return;
    stick.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  return { ref, atBottom, scrollToBottom };
}

/** A scrolling conversation that follows new messages, with a jump-to-latest button. */
export function Thread({ children, className }: { children: ReactNode; className?: string }) {
  const { ref, atBottom, scrollToBottom } = useStickToBottom();
  return (
    <div data-slot="thread" className={cn("relative min-h-0 flex-1", className)}>
      <div ref={ref} className="h-full overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">{children}</div>
      </div>
      <button
        type="button"
        aria-label="Jump to latest"
        tabIndex={atBottom ? -1 : 0}
        aria-hidden={atBottom}
        onClick={() => scrollToBottom()}
        className={cn(
          "absolute bottom-3 left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full border bg-surface-raised text-ink-muted shadow-popover transition-[opacity,scale] duration-200 hover:text-ink [&_svg]:size-4",
          "glass:material glass:border-rim",
          atBottom ? "pointer-events-none scale-90 opacity-0" : "scale-100 opacity-100",
        )}
      >
        <ArrowDown />
      </button>
    </div>
  );
}

/** The empty state of a new conversation: a greeting and, usually, Suggestions below it. */
export function ThreadWelcome({
  icon,
  title,
  description,
  children,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="thread-welcome"
      className={cn("flex flex-col items-center gap-6 py-10 text-center", className)}
    >
      {icon && (
        <div className="flex size-12 items-center justify-center rounded-surface bg-accent/10 text-accent glass:rounded-2xl glass:bg-accent glass:text-accent-ink glass:shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_8px_20px_-8px_var(--accent)] minimal:bg-transparent [&_svg]:size-6">
          {icon}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold tracking-tight glass:text-2xl glass:font-bold minimal:font-medium">
          {title}
        </h2>
        {description && <p className="max-w-md text-sm text-ink-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}
