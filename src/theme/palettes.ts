/**
 * Color themes. Each palette is a handful of numbers; every color token in the app is derived
 * from them in theme.css, so adding a theme is adding one entry here.
 *
 *   hue / chroma     the accent (buttons, focus rings, selection), in OKLCH
 *   hue2             a second hue, used by the Glass style's background
 *   neutralChroma    how much of the hue tints surfaces and text (0 = pure grey)
 *   lightL / darkL   accent lightness in light and dark mode (theme.test.ts holds button text to 4.5:1)
 *   inkOnAccent      text color on the accent: "light" for dark accents, "dark" for bright ones
 *
 * Glass tints its background by chroma (--p-k), so a low-chroma palette stays neutral there.
 */
export interface Palette {
  id: string;
  name: string;
  hue: number;
  chroma: number;
  hue2: number;
  neutralChroma: number;
  lightL?: number;
  darkL?: number;
  inkOnAccent?: "light" | "dark";
}

export const PALETTES: Palette[] = [
  { id: "blueberry", name: "Blueberry", hue: 255, chroma: 0.2, hue2: 300, neutralChroma: 0.01, lightL: 0.55 },
  { id: "ocean", name: "Deep Sea", hue: 242, chroma: 0.17, hue2: 195, neutralChroma: 0.012, lightL: 0.5 },
  { id: "sky", name: "Sky", hue: 232, chroma: 0.15, hue2: 180, neutralChroma: 0.01, lightL: 0.52 },
  { id: "glacier", name: "Glacier", hue: 215, chroma: 0.12, hue2: 170, neutralChroma: 0.014, lightL: 0.53 },
  { id: "teal", name: "Lagoon", hue: 198, chroma: 0.14, hue2: 150, neutralChroma: 0.012, lightL: 0.52 },
  { id: "aurora", name: "Aurora", hue: 172, chroma: 0.15, hue2: 300, neutralChroma: 0.012, lightL: 0.52 },
  { id: "mint", name: "Mint", hue: 165, chroma: 0.16, hue2: 210, neutralChroma: 0.012, lightL: 0.51 },
  { id: "emerald", name: "Emerald", hue: 155, chroma: 0.18, hue2: 190, neutralChroma: 0.01, lightL: 0.5 },
  { id: "forest", name: "Forest", hue: 148, chroma: 0.15, hue2: 95, neutralChroma: 0.012, lightL: 0.49 },
  { id: "bamboo", name: "Spring", hue: 136, chroma: 0.19, hue2: 85, neutralChroma: 0.012, lightL: 0.53 },
  { id: "matcha", name: "Matcha", hue: 125, chroma: 0.13, hue2: 160, neutralChroma: 0.016, lightL: 0.52 },
  { id: "lime", name: "Lime", hue: 128, chroma: 0.22, hue2: 100, neutralChroma: 0.012, lightL: 0.82, darkL: 0.86, inkOnAccent: "dark" },
  { id: "lemon", name: "Lemon", hue: 100, chroma: 0.19, hue2: 65, neutralChroma: 0.012, lightL: 0.84, darkL: 0.87, inkOnAccent: "dark" },
  { id: "amber", name: "Amber", hue: 75, chroma: 0.18, hue2: 40, neutralChroma: 0.012, lightL: 0.79, darkL: 0.82, inkOnAccent: "dark" },
  { id: "sand", name: "Dune", hue: 70, chroma: 0.1, hue2: 30, neutralChroma: 0.016, lightL: 0.55 },
  { id: "peach", name: "Peach", hue: 48, chroma: 0.13, hue2: 15, neutralChroma: 0.014, lightL: 0.8, darkL: 0.83, inkOnAccent: "dark" },
  { id: "tangerine", name: "Tangerine", hue: 52, chroma: 0.2, hue2: 15, neutralChroma: 0.012, lightL: 0.565 },
  { id: "copper", name: "Copper", hue: 42, chroma: 0.14, hue2: 20, neutralChroma: 0.016, lightL: 0.52 },
  { id: "espresso", name: "Cocoa", hue: 45, chroma: 0.08, hue2: 15, neutralChroma: 0.018, lightL: 0.46 },
  { id: "sunset", name: "Sunset", hue: 35, chroma: 0.2, hue2: 330, neutralChroma: 0.012, lightL: 0.58 },
  { id: "coral", name: "Coral", hue: 28, chroma: 0.17, hue2: 65, neutralChroma: 0.012, lightL: 0.57 },
  { id: "cherry", name: "Cherry", hue: 20, chroma: 0.22, hue2: 350, neutralChroma: 0.012, lightL: 0.55 },
  { id: "crimson", name: "Crimson", hue: 22, chroma: 0.22, hue2: 0, neutralChroma: 0.012, lightL: 0.48 },
  { id: "rose", name: "Rose", hue: 355, chroma: 0.18, hue2: 30, neutralChroma: 0.014, lightL: 0.58 },
  { id: "magenta", name: "Magenta", hue: 340, chroma: 0.23, hue2: 300, neutralChroma: 0.012, lightL: 0.56 },
  { id: "plum", name: "Berry", hue: 335, chroma: 0.17, hue2: 285, neutralChroma: 0.014, lightL: 0.53 },
  { id: "orchid", name: "Orchid", hue: 318, chroma: 0.17, hue2: 350, neutralChroma: 0.014, lightL: 0.56 },
  { id: "grape", name: "Grape", hue: 305, chroma: 0.2, hue2: 250, neutralChroma: 0.012, lightL: 0.55 },
  { id: "lavender", name: "Lavender", hue: 295, chroma: 0.13, hue2: 240, neutralChroma: 0.016, lightL: 0.56 },
  { id: "indigo", name: "Electric", hue: 275, chroma: 0.22, hue2: 230, neutralChroma: 0.012, lightL: 0.52 },
  { id: "midnight", name: "Midnight", hue: 268, chroma: 0.16, hue2: 310, neutralChroma: 0.016, lightL: 0.44 },
  { id: "slate", name: "Slate", hue: 245, chroma: 0.05, hue2: 220, neutralChroma: 0.01, lightL: 0.48 },
  {
    id: "snow",
    name: "Snow",
    // White: a white accent in dark mode, a soft silver one in light mode, both with dark text.
    hue: 250,
    chroma: 0,
    hue2: 250,
    neutralChroma: 0,
    lightL: 0.9,
    darkL: 0.98,
    inkOnAccent: "dark",
  },
  {
    id: "mono",
    name: "Ink",
    hue: 0,
    chroma: 0,
    hue2: 0,
    neutralChroma: 0,
    lightL: 0.25,
    darkL: 0.95,
    inkOnAccent: "light",
  },
  {
    id: "graphite",
    name: "Graphite",
    // Truly neutral: any chroma here reads as a blue cast on surfaces and the app icon.
    hue: 250,
    chroma: 0,
    hue2: 250,
    neutralChroma: 0,
    lightL: 0.42,
    darkL: 0.86,
    inkOnAccent: "light",
  },
];

export const DEFAULT_PALETTE = "blueberry";

/** The palette picked as "Custom" in Settings. */
export const CUSTOM_PALETTE_ID = "custom";

/** WCAG relative luminance of an OKLCH color (Björn Ottosson's OKLab -> linear sRGB). */
export function luminance(l: number, c: number, hueDeg: number): number {
  const h = (hueDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const r = clamp(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_);
  const g = clamp(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_);
  const bl = clamp(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

const contrast = (y1: number, y2: number) => (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05);

/**
 * The custom palette has no hand-tuned lightness, so pick its button text by contrast: a yellow or
 * lime hue gets dark text instead of unreadable white.
 */
function customInk(c: Omit<Palette, "id" | "name">): Palette["inkOnAccent"] {
  const accent = luminance(c.lightL ?? 0.55, c.chroma, c.hue);
  return contrast(accent, luminance(0.99, 0, 0)) >= contrast(accent, luminance(0.22, 0, 0))
    ? "light"
    : "dark";
}

export function findPalette(id: string, custom: Omit<Palette, "id" | "name">): Palette {
  if (id === CUSTOM_PALETTE_ID) return { id, name: "Custom", inkOnAccent: customInk(custom), ...custom };
  return PALETTES.find((p) => p.id === id) ?? (PALETTES[0] as Palette);
}

/** The accent as a CSS color, for swatches. */
export function accentColor(p: Palette, dark = false): string {
  return `oklch(${dark ? (p.darkL ?? 0.72) : (p.lightL ?? 0.55)} ${p.chroma} ${p.hue})`;
}

/** CSS custom properties that theme.css turns into the full token set. */
export function paletteVars(p: Palette): Record<string, string> {
  const graphite = p.inkOnAccent === "light" && p.chroma < 0.03;
  const k = p.chroma / 0.09;
  return {
    "--p-h": String(p.hue),
    "--p-c": String(p.chroma),
    "--p-h2": String(p.hue2),
    "--p-nc": String(p.neutralChroma),
    "--p-k": Math.min(1, k).toFixed(3),
    "--p-l-light": String(p.lightL ?? 0.55),
    "--p-l-dark": String(p.darkL ?? 0.72),
    // Text on the accent. Graphite's dark-mode accent is near white, so its ink flips there.
    "--p-on-light": p.inkOnAccent === "dark" ? "0.22" : "0.99",
    "--p-on-dark": p.inkOnAccent === "dark" || graphite ? "0.2" : "0.16",
  };
}
