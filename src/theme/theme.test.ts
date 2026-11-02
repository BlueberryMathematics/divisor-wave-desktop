import { describe, expect, it } from "vitest";
import { DEFAULT_CUSTOM_PALETTE } from "@/stores/settings";
import { applyAppearance } from "./apply";
import { FONT_PACKS } from "./fonts";
import {
  CUSTOM_PALETTE_ID,
  DEFAULT_PALETTE,
  findPalette,
  PALETTES,
  type Palette,
  paletteVars,
} from "./palettes";
import { STYLES } from "./styles";

// OKLCH -> sRGB relative luminance (Björn Ottosson's matrices), for WCAG contrast.
function luminance(l: number, c: number, hDeg: number) {
  const h = (hDeg * Math.PI) / 180;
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

/** Mirrors --accent / --accent-ink in theme.css. */
function accentContrast(p: Palette, dark: boolean) {
  const v = paletteVars(p);
  const accent = dark
    ? luminance(Number(v["--p-l-dark"]), p.chroma * 0.85, p.hue)
    : luminance(Number(v["--p-l-light"]), p.chroma, p.hue);
  const ink = dark
    ? luminance(Number(v["--p-on-dark"]), 0.02, p.hue)
    : luminance(Number(v["--p-on-light"]), 0.01, p.hue);
  return contrast(accent, ink);
}

describe("palettes", () => {
  it("has unique ids, none clashing with the custom slot", () => {
    const ids = PALETTES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(CUSTOM_PALETTE_ID);
    expect(ids).toContain(DEFAULT_PALETTE);
  });

  it.each(PALETTES.map((p) => [p.name, p] as const))("%s keeps button text readable", (_, p) => {
    // 4.5:1 is WCAG AA for normal text, which is what sits on a primary button.
    expect(accentContrast(p, false)).toBeGreaterThanOrEqual(4.5);
    expect(accentContrast(p, true)).toBeGreaterThanOrEqual(4.5);
  });

  it("produces every variable theme.css reads", () => {
    for (const p of PALETTES) {
      const vars = paletteVars(p);
      for (const name of [
        "--p-h",
        "--p-c",
        "--p-h2",
        "--p-nc",
        "--p-l-light",
        "--p-l-dark",
        "--p-on-light",
        "--p-on-dark",
      ]) {
        expect(Number.isFinite(Number(vars[name])), `${p.id} ${name}`).toBe(true);
      }
    }
  });

  it("falls back to the default for an unknown id and builds the custom one from settings", () => {
    expect(findPalette("gone-in-a-later-version", DEFAULT_CUSTOM_PALETTE).id).toBe(DEFAULT_PALETTE);
    const custom = findPalette(CUSTOM_PALETTE_ID, { ...DEFAULT_CUSTOM_PALETTE, hue: 42 });
    expect(custom.hue).toBe(42);
  });

  it("gives a custom palette dark button text on light hues and light text on dark ones", () => {
    const yellow = findPalette(CUSTOM_PALETTE_ID, {
      ...DEFAULT_CUSTOM_PALETTE,
      hue: 100,
      chroma: 0.16,
      lightL: 0.8,
    });
    expect(yellow.inkOnAccent).toBe("dark");
    const blue = findPalette(CUSTOM_PALETTE_ID, {
      ...DEFAULT_CUSTOM_PALETTE,
      hue: 260,
      chroma: 0.16,
      lightL: 0.5,
    });
    expect(blue.inkOnAccent).toBe("light");
  });
});

describe("styles", () => {
  it("lists classic, glass and minimal with unique ids", () => {
    expect(STYLES.map((s) => s.id)).toEqual(["classic", "glass", "minimal"]);
  });
});

describe("applyAppearance", () => {
  it("writes mode, style, palette and variables onto the root", () => {
    const root = document.createElement("html");
    applyAppearance(
      { theme: "dark", palette: "mint", style: "glass", customPalette: DEFAULT_CUSTOM_PALETTE },
      root,
    );
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.style.colorScheme).toBe("dark");
    expect(root.dataset.style).toBe("glass");
    expect(root.dataset.palette).toBe("mint");
    const mint = PALETTES.find((p) => p.id === "mint");
    expect(root.style.getPropertyValue("--p-h")).toBe(String(mint?.hue));

    applyAppearance(
      { theme: "light", palette: "mint", style: "minimal", customPalette: DEFAULT_CUSTOM_PALETTE },
      root,
    );
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.dataset.style).toBe("minimal");
  });

  it("sets a font pack's faces inline and clears them for the style default", () => {
    const root = document.createElement("html");
    const base = {
      theme: "light",
      palette: "mint",
      style: "classic",
      customPalette: DEFAULT_CUSTOM_PALETTE,
    } as const;
    applyAppearance({ ...base, fontPack: "geist" }, root);
    expect(root.style.getPropertyValue("--font-pack-ui")).toContain("Geist Variable");
    expect(root.style.getPropertyValue("--font-pack-code")).toContain("Geist Mono Variable");
    applyAppearance({ ...base, fontPack: "style" }, root);
    expect(root.style.getPropertyValue("--font-pack-ui")).toBe("");
    expect(root.style.getPropertyValue("--font-pack-code")).toBe("");
  });

  it("has unique font pack ids", () => {
    const ids = FONT_PACKS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
