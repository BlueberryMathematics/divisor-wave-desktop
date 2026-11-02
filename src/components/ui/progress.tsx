import { cn } from "@/lib/utils";

export function Progress({ value, className }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn(
        "h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken glass:h-2 glass:bg-ink/10 glass:shadow-[inset_0_1px_1px_rgb(0_0_0/0.1)] minimal:h-px minimal:rounded-none minimal:bg-line",
        className,
      )}
    >
      <div
        // scaleX, not width: animating it is compositor-only, with no layout per frame.
        className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-300 ease-out"
        style={{ transform: `scaleX(${pct / 100})` }}
      />
    </div>
  );
}
