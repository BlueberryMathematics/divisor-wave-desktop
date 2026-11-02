import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatTokens } from "./format";

/** Below 65% it's the accent, then amber, then red past 85%: room left at a glance. */
export function contextTone(fraction: number) {
  return fraction >= 0.85 ? "bad" : fraction >= 0.65 ? "warn" : "ok";
}

/**
 * How full the model's context window is. A small ring for a composer toolbar, or a labelled
 * bar for a settings panel; both explain themselves on hover.
 */
export function ContextMeter({
  used,
  total,
  cached,
  variant = "ring",
  className,
}: {
  used: number;
  total: number;
  cached?: number;
  variant?: "ring" | "bar";
  className?: string;
}) {
  const fraction = Math.min(1, used / Math.max(total, 1));
  const tone = contextTone(fraction);
  const color = tone === "bad" ? "var(--bad)" : tone === "warn" ? "var(--warn)" : "var(--accent)";
  const pct = Math.round(fraction * 100);
  const detail = (
    <span className="flex flex-col gap-0.5">
      <span>
        {formatTokens(used)} of {formatTokens(total)} tokens ({pct}%)
      </span>
      {cached != null && cached > 0 && <span className="opacity-70">{formatTokens(cached)} from cache</span>}
    </span>
  );
  const meter = {
    role: "meter",
    "aria-label": "Context used",
    "aria-valuemin": 0,
    "aria-valuemax": total,
    "aria-valuenow": used,
  } as const;

  if (variant === "bar") {
    return (
      <div data-slot="context-meter" className={cn("flex flex-col gap-1.5", className)}>
        <div className="flex justify-between text-xs text-ink-muted">
          <span>Context</span>
          <span className="tabular-nums">
            {formatTokens(used)} / {formatTokens(total)}
          </span>
        </div>
        <div
          {...meter}
          className="h-1.5 overflow-hidden rounded-full bg-surface-sunken glass:bg-ink/10 minimal:h-px"
        >
          <div
            className="h-full origin-left rounded-full transition-[transform,background-color] duration-300"
            style={{ transform: `scaleX(${fraction})`, background: color }}
          />
        </div>
      </div>
    );
  }

  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <Tooltip content={detail}>
      <button
        type="button"
        {...meter}
        data-slot="context-meter"
        className={cn("flex items-center gap-1.5 text-xs text-ink-muted tabular-nums", className)}
      >
        <svg viewBox="0 0 18 18" className="size-4 -rotate-90" aria-hidden>
          <circle
            cx="9"
            cy="9"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.2"
            strokeWidth="2.5"
          />
          <circle
            cx="9"
            cy="9"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - fraction)}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        {pct}%
      </button>
    </Tooltip>
  );
}
