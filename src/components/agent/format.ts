/** 840 -> "840", 12_400 -> "12.4k", 1_250_000 -> "1.25M". */
export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 1_000_000) return `${trim(n / 1000, n < 10_000 ? 1 : n < 100_000 ? 1 : 0)}k`;
  return `${trim(n / 1_000_000, 2)}M`;
}

/** 400 -> "under a second", 12_300 -> "12s", 135_000 -> "2m 15s". */
export function formatDuration(ms: number): string {
  if (ms < 1000) return "under a second";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest ? `${m}m ${rest}s` : `${m}m`;
}

const trim = (n: number, digits: number) => Number(n.toFixed(digits)).toString();
