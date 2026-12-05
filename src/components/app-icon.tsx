import { inDesktop, invoke } from "@/lib/platform";

/** The wave mark from public/icon.svg (sin(πx/n) for n = 1..4), its tile tinted by the palette. */
interface IconColors {
  h: number;
  c: number;
  h2: number;
}

/** The tile behind the waves: pale in light mode, deep in dark mode. */
function layers({ h, c }: IconColors, dark: boolean) {
  const chroma = Math.max(c, 0.04);
  return dark
    ? {
        bg: `oklch(0.23 ${Math.min(chroma * 0.35, 0.06)} ${h})`,
        edge: "oklch(1 0 0 / 0.12)",
      }
    : {
        bg: `oklch(0.985 ${Math.min(chroma * 0.12, 0.02)} ${h})`,
        edge: "oklch(0 0 0 / 0.1)",
      };
}

/**
 * The icon as SVG markup. `inset` leaves the transparent margin macOS expects around a Dock
 * icon (about 10% each side); the in-app mark uses none.
 */
export function appIconSvg(colors: IconColors, dark: boolean, inset = 0) {
  const l = layers(colors, dark);
  const w = dark ? WAVES_DARK : WAVES_LIGHT;
  const size = 512 - inset * 2;
  const rx = size * 0.225;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect x="${inset + 2}" y="${inset + 2}" width="${size - 4}" height="${size - 4}" rx="${rx}" fill="${l.bg}" stroke="${l.edge}" stroke-width="4"/>
  <g transform="translate(256 256) scale(${size / 512}) translate(-256 -256)" fill="none" stroke-linecap="round" stroke-width="20">
    <path d="M72 256H440" stroke="${l.edge}" stroke-width="6"/>
    <path d="M72 256 Q118 48 164 256 T256 256 T348 256 T440 256" stroke="${w[3]}"/>
    <path d="M72 256 Q133.333 48 194.667 256 T317.3 256 T440 256" stroke="${w[2]}"/>
    <path d="M72 256 Q164 48 256 256 T440 256" stroke="${w[1]}"/>
    <path d="M72 256 Q256 48 440 256" stroke="${w[0]}"/>
  </g>
</svg>`;
}

// Fixed hues, far apart, so the four waves stay distinct whatever the theme.
const WAVES_DARK = ["#34d399", "#38bdf8", "#f472b6", "#fbbf24"];
const WAVES_LIGHT = ["#059669", "#0284c7", "#db2777", "#d97706"];

function currentColors(root = document.documentElement): IconColors {
  const v = (name: string, fallback: number) =>
    Number.parseFloat(getComputedStyle(root).getPropertyValue(name)) || fallback;
  return { h: v("--p-h", 255), c: v("--p-c", 0.17), h2: v("--p-h2", 290) };
}

/** The app"s mark in the current theme and mode, for the sidebar and anywhere else in the UI. */
export function AppIcon({ className }: { className?: string }) {
  // Colors come from --icon-* in theme.css, so it repaints with the theme without a re-render.
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={className}>
      <rect
        x="4"
        y="4"
        width="504"
        height="504"
        rx="113"
        strokeWidth="8"
        style={{ fill: "var(--icon-bg)", stroke: "var(--icon-edge)" }}
      />
      <g fill="none" strokeLinecap="round" strokeWidth="24">
        <path d="M72 256H440" strokeWidth="8" style={{ stroke: "var(--icon-edge)" }} />
        <path d="M72 256 Q118 48 164 256 T256 256 T348 256 T440 256" className="stroke-[#d97706] dark:stroke-[#fbbf24]" />
        <path d="M72 256 Q133.333 48 194.667 256 T317.3 256 T440 256" className="stroke-[#db2777] dark:stroke-[#f472b6]" />
        <path d="M72 256 Q164 48 256 256 T440 256" className="stroke-[#0284c7] dark:stroke-[#38bdf8]" />
        <path d="M72 256 Q256 48 440 256" className="stroke-[#059669] dark:stroke-[#34d399]" />
      </g>
    </svg>
  );
}

let pending: ReturnType<typeof setTimeout> | undefined;

/**
 * Repaints the Dock / taskbar icon in the current theme. Debounced, since dragging the custom
 * palette"s sliders changes the theme many times a second.
 */
export function syncAppIcon() {
  if (!inDesktop) return;
  clearTimeout(pending);
  pending = setTimeout(async () => {
    const mac = /Mac/.test(navigator.userAgent);
    const dark = document.documentElement.classList.contains("dark");
    const svg = appIconSvg(currentColors(), dark, mac ? 50 : 0);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    canvas.getContext("2d")?.drawImage(img, 0, 0, 512, 512);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) return;
    const png = Array.from(new Uint8Array(await blob.arrayBuffer()));
    await invoke("set_app_icon", { png }).catch(() => {});
  }, 250);
}
