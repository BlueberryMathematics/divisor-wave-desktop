/**
 * Font packs: a UI face and a matching monospace. Importing the CSS only registers @font-face
 * rules; the browser downloads a file the first time a pack using it is picked, so unused packs
 * cost nothing at runtime. Adding a pack is an npm install, an import and one entry here.
 */
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/ibm-plex-sans";
import "@fontsource/ibm-plex-mono";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource-variable/nunito";
import "@fontsource-variable/fira-code";
import "@fontsource-variable/space-grotesk";
import "@fontsource/space-mono";
import "@fontsource/space-mono/700.css";
import "@fontsource-variable/source-serif-4";
import "@fontsource-variable/pixelify-sans";
import "@fontsource/vt323";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-mono";
import "@fontsource/dm-mono/500.css";
import "@fontsource-variable/manrope";
import "@fontsource-variable/source-code-pro";
import "@fontsource-variable/outfit";
import "@fontsource-variable/red-hat-mono";
import "@fontsource-variable/lexend";
import "@fontsource-variable/roboto-mono";
import "@fontsource-variable/figtree";
import "@fontsource-variable/martian-mono";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/atkinson-hyperlegible-mono";
import "@fontsource-variable/fraunces";
import "@fontsource/courier-prime";
import "@fontsource/courier-prime/700.css";

export interface FontPack {
  id: string;
  name: string;
  description: string;
  /** null: keep the font the style picks (Inter, or SF on Glass). */
  ui: string | null;
  mono: string | null;
}

const SANS = "ui-sans-serif, system-ui, sans-serif";
const MONO = "ui-monospace, Menlo, monospace";

export const FONT_PACKS: FontPack[] = [
  { id: "style", name: "Style default", description: "Whatever the style uses.", ui: null, mono: null },
  {
    id: "system",
    name: "System",
    description: "The OS font: SF on macOS, Segoe on Windows.",
    ui: `-apple-system, BlinkMacSystemFont, "Segoe UI", ${SANS}`,
    mono: `ui-monospace, "SF Mono", "Cascadia Code", Menlo, monospace`,
  },
  {
    id: "inter",
    name: "Inter",
    description: "Neutral and very legible, with JetBrains Mono.",
    ui: `"Inter Variable", ${SANS}`,
    mono: `"JetBrains Mono Variable", ${MONO}`,
  },
  {
    id: "geist",
    name: "Geist",
    description: "Vercel's crisp geometric pair.",
    ui: `"Geist Variable", ${SANS}`,
    mono: `"Geist Mono Variable", ${MONO}`,
  },
  {
    id: "plex",
    name: "IBM Plex",
    description: "Engineered, a little technical.",
    ui: `"IBM Plex Sans Variable", ${SANS}`,
    mono: `"IBM Plex Mono", ${MONO}`,
  },
  {
    id: "nunito",
    name: "Nunito",
    description: "Soft rounded letters, with Fira Code.",
    ui: `"Nunito Variable", ${SANS}`,
    mono: `"Fira Code Variable", ${MONO}`,
  },
  {
    id: "grotesk",
    name: "Space Grotesk",
    description: "Quirky grotesk with a retro mono.",
    ui: `"Space Grotesk Variable", ${SANS}`,
    mono: `"Space Mono", ${MONO}`,
  },
  {
    id: "serif",
    name: "Editorial",
    description: "Source Serif for an editorial feel.",
    ui: `"Source Serif 4 Variable", ui-serif, Georgia, serif`,
    mono: `"IBM Plex Mono", ${MONO}`,
  },
  {
    id: "dm",
    name: "DM Sans",
    description: "Low-contrast and friendly, with DM Mono.",
    ui: `"DM Sans Variable", ${SANS}`,
    mono: `"DM Mono", ${MONO}`,
  },
  {
    id: "manrope",
    name: "Manrope",
    description: "Modern open shapes, with Source Code Pro.",
    ui: `"Manrope Variable", ${SANS}`,
    mono: `"Source Code Pro Variable", ${MONO}`,
  },
  {
    id: "jakarta",
    name: "Plus Jakarta",
    description: "Polished and a little condensed.",
    ui: `"Plus Jakarta Sans Variable", ${SANS}`,
    mono: `"JetBrains Mono Variable", ${MONO}`,
  },
  {
    id: "figtree",
    name: "Figtree",
    description: "Clean and warm, with a wide Martian Mono.",
    ui: `"Figtree Variable", ${SANS}`,
    mono: `"Martian Mono Variable", ${MONO}`,
  },
  {
    id: "outfit",
    name: "Outfit",
    description: "Round geometric, poster-like.",
    ui: `"Outfit Variable", ${SANS}`,
    mono: `"Red Hat Mono Variable", ${MONO}`,
  },
  {
    id: "lexend",
    name: "Lexend",
    description: "Wide spacing, made for easy reading.",
    ui: `"Lexend Variable", ${SANS}`,
    mono: `"Roboto Mono Variable", ${MONO}`,
  },
  {
    id: "atkinson",
    name: "Hyperlegible",
    description: "Atkinson: every letter distinct, for low vision.",
    ui: `"Atkinson Hyperlegible Next Variable", ${SANS}`,
    mono: `"Atkinson Hyperlegible Mono Variable", ${MONO}`,
  },
  {
    id: "storybook",
    name: "Storybook",
    description: "Fraunces, a soft and slightly wonky serif.",
    ui: `"Fraunces Variable", ui-serif, Georgia, serif`,
    mono: `"DM Mono", ${MONO}`,
  },
  {
    id: "typewriter",
    name: "Typewriter",
    description: "Courier Prime everywhere.",
    ui: `"Courier Prime", ${MONO}`,
    mono: `"Courier Prime", ${MONO}`,
  },
  {
    id: "terminal",
    name: "Terminal",
    description: "Monospace everywhere.",
    ui: `"JetBrains Mono Variable", ${MONO}`,
    mono: `"JetBrains Mono Variable", ${MONO}`,
  },
  {
    id: "pixel",
    name: "Pixel",
    description: "8-bit letters; pairs with the Pixel icons.",
    ui: `"Pixelify Sans Variable", ${SANS}`,
    mono: `"VT323", ${MONO}`,
  },
];

export const DEFAULT_FONT_PACK = "style";

export function findFontPack(id: string): FontPack {
  return FONT_PACKS.find((f) => f.id === id) ?? (FONT_PACKS[0] as FontPack);
}
