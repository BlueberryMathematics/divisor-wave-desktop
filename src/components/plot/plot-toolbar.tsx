import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Plotly-style modebar glyphs, drawn on a 24px grid. */
const GLYPHS = {
  camera: (
    <>
      <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  zoom: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="m15 15 5 5M8 10.5h5" />
    </>
  ),
  pan: <path d="M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5" />,
  orbit: (
    <>
      <path d="M19 12a7 7 0 0 1-12.6 4.2M5 12a7 7 0 0 1 12.6-4.2" />
      <path d="M17.6 4v3.8h-3.8M6.4 20v-3.8h3.8" />
    </>
  ),
  spin: (
    <>
      <path d="M12 3v11" />
      <ellipse cx="12" cy="16.5" rx="7" ry="3" />
      <path d="m15 13.5 2 3-3 1" />
    </>
  ),
  home: <path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10 19v-5h4v5" />,
  saved: (
    <>
      <rect x="3" y="7" width="12" height="10" rx="1.5" />
      <path d="m15 11 6-3v8l-6-3" />
    </>
  ),
  axes: (
    <>
      <path d="M4 4v16h16" />
      <path d="M9 4v12M14 4v12M19 4v12M4 9h15M4 14h15" strokeOpacity="0.5" />
    </>
  ),
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  fullscreen: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="M8 12V9h3M16 12v3h-3" />
    </>
  ),
  shrink: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
} satisfies Record<string, ReactNode>;

export type ToolId = keyof typeof GLYPHS;

export interface Tool {
  id: ToolId;
  label: string;
  active?: boolean;
  onClick: () => void;
}

/** A row of icon buttons over a plot's top-right corner; groups are separated by a gap. */
export function PlotToolbar({ groups, className }: { groups: Tool[][]; className?: string }) {
  return (
    <div
      className={cn(
        "absolute top-2 right-2 z-10 flex items-center gap-3 rounded-item bg-black/45 px-2 py-1 text-white/70 backdrop-blur-sm",
        className,
      )}
    >
      {groups.map((g) => (
        <div key={g.map((t) => t.id).join()} className="flex items-center gap-0.5">
          {g.map((t) => (
            <button
              key={t.id}
              type="button"
              title={t.label}
              aria-label={t.label}
              aria-pressed={t.active}
              onClick={t.onClick}
              className="flex size-7 items-center justify-center rounded-item transition-colors hover:bg-white/12 hover:text-white aria-pressed:bg-white/18 aria-pressed:text-white"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-[18px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                {GLYPHS[t.id]}
              </svg>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
