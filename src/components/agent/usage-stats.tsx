import { Gauge } from "@/components/icons";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatDuration, formatTokens } from "./format";

/** One quiet line under an answer, "42 tok/s · 812 tokens", with the full breakdown on hover. */
export function UsageStats({
  tokensPerSecond,
  outputTokens,
  inputTokens,
  timeToFirstTokenMs,
  durationMs,
  className,
}: {
  tokensPerSecond?: number;
  outputTokens?: number;
  inputTokens?: number;
  timeToFirstTokenMs?: number;
  durationMs?: number;
  className?: string;
}) {
  const rows: [string, string][] = [];
  if (inputTokens != null) rows.push(["Prompt", `${formatTokens(inputTokens)} tokens`]);
  if (outputTokens != null) rows.push(["Answer", `${formatTokens(outputTokens)} tokens`]);
  if (tokensPerSecond != null) rows.push(["Speed", `${tokensPerSecond.toFixed(1)} tok/s`]);
  if (timeToFirstTokenMs != null) rows.push(["First token", `${(timeToFirstTokenMs / 1000).toFixed(2)}s`]);
  if (durationMs != null) rows.push(["Total", formatDuration(durationMs)]);

  return (
    <Tooltip
      content={
        <span className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
          {rows.map(([k, v]) => (
            <span key={k} className="contents">
              <span className="opacity-70">{k}</span>
              <span className="text-right tabular-nums">{v}</span>
            </span>
          ))}
        </span>
      }
    >
      <button
        type="button"
        data-slot="usage-stats"
        className={cn(
          "flex items-center gap-1.5 text-xs text-ink-muted tabular-nums hover:text-ink [&_svg]:size-3.5",
          className,
        )}
      >
        <Gauge />
        {[
          tokensPerSecond != null && `${Math.round(tokensPerSecond)} tok/s`,
          outputTokens != null && `${formatTokens(outputTokens)} tokens`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </button>
    </Tooltip>
  );
}
