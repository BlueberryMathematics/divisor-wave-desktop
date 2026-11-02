import { cn } from "@/lib/utils";

export interface MemorySegment {
  label: string;
  value: number;
}

// Segments step down from the full accent, so any palette gives a readable stack.
const SHADES = [
  "var(--accent)",
  "color-mix(in oklch, var(--accent) 60%, var(--surface-sunken))",
  "color-mix(in oklch, var(--accent) 32%, var(--surface-sunken))",
  "var(--ink-muted)",
];

/**
 * What's using memory, stacked against what there is: weights, KV cache, everything else.
 * Turns red, with a note, when the parts add up to more than `total`.
 */
export function MemoryBar({
  total,
  segments,
  unit = "GB",
  label = "Memory",
  className,
}: {
  total: number;
  segments: MemorySegment[];
  unit?: string;
  label?: string;
  className?: string;
}) {
  const used = segments.reduce((n, s) => n + s.value, 0);
  const over = used > total;
  const scale = Math.max(total, used);
  const fmt = (n: number) => `${Number(n.toFixed(1))} ${unit}`;
  return (
    <div data-slot="memory-bar" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-ink-muted">{label}</span>
        <span className={cn("tabular-nums", over ? "font-medium text-bad" : "text-ink-muted")}>
          {fmt(used)} of {fmt(total)}
          {over && " (won't fit)"}
        </span>
      </div>
      <div
        role="img"
        aria-label={`${label}: ${segments.map((s) => `${s.label} ${fmt(s.value)}`).join(", ")}, ${fmt(total)} available`}
        className="flex h-2 gap-px overflow-hidden rounded-full bg-surface-sunken glass:h-2.5 glass:bg-ink/10 minimal:h-1 minimal:rounded-none"
      >
        {segments.map((s, i) => (
          <div
            key={s.label}
            className="h-full transition-[flex-grow] duration-300 first:rounded-l-full"
            style={{
              flexGrow: s.value / scale,
              flexBasis: 0,
              background: over ? "var(--bad)" : SHADES[i % SHADES.length],
            }}
          />
        ))}
        <div style={{ flexGrow: Math.max(0, total - used) / scale, flexBasis: 0 }} />
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        {segments.map((s, i) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: SHADES[i % SHADES.length] }} />
            {s.label} <span className="text-ink tabular-nums">{fmt(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
