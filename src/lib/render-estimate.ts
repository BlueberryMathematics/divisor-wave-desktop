/** Render progress is an estimate: a render reports nothing until it's done, so the bar runs against
 * how fast this function rendered last time (points per second, kept in localStorage). */
const KEY = "divisor-wave.render-rates";

type Rates = Record<string, number>;

function load(): Rates {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Rates;
  } catch {
    return {};
  }
}

export function expectedSeconds(fn: string, points: number): number | null {
  const rate = load()[fn];
  return rate ? points / rate : null;
}

export function recordRender(fn: string, points: number, seconds: number) {
  if (seconds <= 0) return;
  localStorage.setItem(KEY, JSON.stringify({ ...load(), [fn]: points / seconds }));
}

/** 0-100. Known speed: elapsed over expected, held at 95 until it lands. Unknown: eases toward 90. */
export function renderProgress(elapsed: number, expected: number | null): number {
  if (expected) return Math.min(95, (elapsed / expected) * 100);
  return 90 * (1 - Math.exp(-elapsed / 20));
}
