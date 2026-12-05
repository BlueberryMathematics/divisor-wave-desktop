const WAVES = [
  { period: 960, amp: 11, seconds: 38, color: "stroke-[#059669] dark:stroke-[#34d399]" },
  { period: 480, amp: 11, seconds: 26, color: "stroke-[#0284c7] dark:stroke-[#38bdf8]" },
  { period: 320, amp: 11, seconds: 19, color: "stroke-[#db2777] dark:stroke-[#f472b6]" },
  { period: 240, amp: 11, seconds: 14, color: "stroke-[#d97706] dark:stroke-[#fbbf24]" },
];
const SPAN = 4200; // wider than any window, plus one period to slide through
const MID = 18;

/** A sine wave as a chain of parabolic half-waves, `SPAN + period` long so one period can scroll off. */
function wavePath(period: number, amp: number) {
  const half = period / 2;
  let d = `M0 ${MID} Q${half / 2} ${MID - 2 * amp} ${half} ${MID}`;
  for (let x = 2 * half; x <= SPAN + period; x += half) d += ` T${x} ${MID}`;
  return d;
}

/** The app icon's sin(πx/n) waves, drifting along the title bar. Decorative; ignores the pointer. */
export function TitlebarWaves() {
  return (
    <svg
      aria-hidden
      className="titlebar-waves pointer-events-none absolute inset-y-0 right-12 left-24 h-full w-[calc(100%-9rem)] overflow-hidden [[data-titlebar=custom]_&]:left-3 [[data-titlebar=custom]_&]:w-[calc(100%-13.5rem)]"
    >
      <g fill="none" strokeWidth="1.75" strokeLinecap="round" strokeOpacity="0.55">
        {WAVES.map((w) => (
          <path
            key={w.period}
            d={wavePath(w.period, w.amp)}
            className={`titlebar-wave ${w.color}`}
            style={{ "--wave-period": `${-w.period}px`, animationDuration: `${w.seconds}s` } as React.CSSProperties}
          />
        ))}
      </g>
    </svg>
  );
}
