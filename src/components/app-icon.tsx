import { inDesktop, invoke } from "@/lib/platform";

/** The wave mark from public/icon.svg (sin(πx/n) for n = 1..4), recolored from the palette's hue numbers. */
interface IconColors {
  h: number;
  c: number;
  h2: number;
}

// Halfway around the shorter way, so 350° and 10° meet at 0°, not 180°.
const midHue = (a: number, b: number) => {
  const d = ((b - a + 540) % 360) - 180;
  return (a + d / 2 + 360) % 360;
};

/** Light mode: a pale tile with deep strokes. Dark mode: a deep tile with bright strokes. */
function layers({ h, c, h2 }: IconColors, dark: boolean) {
  const chroma = Math.max(c, 0.04);
  const mid = midHue(h, h2);
  return dark
    ? {
        bg: `oklch(0.23 ${Math.min(chroma * 0.35, 0.06)} ${h})`,
        edge: "oklch(1 0 0 / 0.12)",
        top: `oklch(0.8 ${chroma} ${h})`,
        middle: `oklch(0.76 ${chroma} ${mid})`,
        bottom: `oklch(0.72 ${chroma} ${h2})`,
      }
    : {
        bg: `oklch(0.985 ${Math.min(chroma * 0.12, 0.02)} ${h})`,
        edge: "oklch(0 0 0 / 0.1)",
        top: `oklch(0.58 ${chroma} ${h})`,
        middle: `oklch(0.62 ${chroma} ${mid})`,
        bottom: `oklch(0.66 ${chroma} ${h2})`,
      };
}

/**
 * The icon as SVG markup. `inset` leaves the transparent margin macOS expects around a Dock
 * icon (about 10% each side); the in-app mark uses none.
 */
export function appIconSvg(colors: IconColors, dark: boolean, inset = 0) {
  const l = layers(colors, dark);
  const size = 512 - inset * 2;
  const rx = size * 0.225;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect x="${inset + 2}" y="${inset + 2}" width="${size - 4}" height="${size - 4}" rx="${rx}" fill="${l.bg}" stroke="${l.edge}" stroke-width="4"/>
  <g transform="translate(256 256) scale(${size / 512}) translate(-256 -256)" fill="none" stroke-linecap="round" stroke-width="18">
    <path d="M96 262H416" stroke="${l.edge}" stroke-width="6"/>
    <path d="M96 262 Q136 106 176 262 T256 262 T336 262 T416 262" stroke="${l.bottom}" stroke-opacity="0.6"/>
    <path d="M96 262 Q149.3 106 202.7 262 T309.3 262 T416 262" stroke="${l.bottom}"/>
    <path d="M96 262 Q176 106 256 262 T416 262" stroke="${l.middle}"/>
    <path d="M96 262 Q256 106 416 262" stroke="${l.top}"/>
  </g>
</svg>`;
}

function currentColors(root = document.documentElement): IconColors {
  const v = (name: string, fallback: number) =>
    Number.parseFloat(getComputedStyle(root).getPropertyValue(name)) || fallback;
  return { h: v("--p-h", 255), c: v("--p-c", 0.17), h2: v("--p-h2", 290) };
}

/** The app's mark in the current theme and mode, for the sidebar and anywhere else in the UI. */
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
      <g fill="none" strokeLinecap="round" strokeWidth="22">
        <path d="M96 262H416" strokeWidth="8" style={{ stroke: "var(--icon-edge)" }} />
        <path d="M96 262 Q136 106 176 262 T256 262 T336 262 T416 262" strokeOpacity="0.6" style={{ stroke: "var(--icon-bottom)" }} />
        <path d="M96 262 Q149.3 106 202.7 262 T309.3 262 T416 262" style={{ stroke: "var(--icon-bottom)" }} />
        <path d="M96 262 Q176 106 256 262 T416 262" style={{ stroke: "var(--icon-middle)" }} />
        <path d="M96 262 Q256 106 416 262" style={{ stroke: "var(--icon-top)" }} />
      </g>
    </svg>
  );
}

let pending: ReturnType<typeof setTimeout> | undefined;

/**
 * Repaints the Dock / taskbar icon in the current theme. Debounced, since dragging the custom
 * palette's sliders changes the theme many times a second.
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
