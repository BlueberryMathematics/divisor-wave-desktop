import type { CustomPalette, Theme } from "@/stores/settings";
import { findFontPack } from "./fonts";
import { findPalette, paletteVars } from "./palettes";
import { DEFAULT_GLASS, DEFAULT_TINT, type GlassSettings, glassVars, type StyleId, tintVars } from "./styles";

export interface Appearance {
  theme: Theme;
  palette: string;
  style: StyleId;
  customPalette: CustomPalette;
  fontPack?: string;
  glass?: GlassSettings;
  tint?: number;
}

const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Writes the palette variables, style and mode onto <html>. Cheap: no React involved. */
export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement) {
  const dark = a.theme === "dark" || (a.theme === "system" && prefersDark());
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  root.dataset.style = a.style;
  root.dataset.palette = a.palette;
  const vars = {
    ...paletteVars(findPalette(a.palette, a.customPalette)), ...glassVars(a.glass ?? DEFAULT_GLASS),
    ...tintVars(a.tint ?? DEFAULT_TINT),
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  // "Style default" removes them, falling back to the style's --font-ui and --font-code.
  const font = findFontPack(a.fontPack ?? "style");
  for (const [name, value] of [
    ["--font-pack-ui", font.ui],
    ["--font-pack-code", font.mono],
  ] as const) {
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
}
