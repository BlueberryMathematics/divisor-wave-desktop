/**
 * Component styles: shape, material, depth and motion. Colors come from the palette; a style
 * decides how surfaces, corners and movement look. The CSS for each lives in theme.css under
 * [data-style="<id>"].
 */
export interface StyleDef {
  id: "classic" | "glass" | "minimal";
  name: string;
  description: string;
  /** Rough corner sizes, for the picker's preview. */
  preview: { control: string; surface: string };
}

export const STYLES: StyleDef[] = [
  {
    id: "classic",
    name: "Classic",
    description: "Crisp borders, soft shadows, modest corners. The default.",
    preview: { control: "6px", surface: "12px" },
  },
  {
    id: "glass",
    name: "Glass",
    description: "Frosted translucent surfaces, pill controls and generous rounding.",
    preview: { control: "999px", surface: "22px" },
  },
  {
    id: "minimal",
    name: "Minimal",
    description: "Flat and quiet: hairlines, no shadows, color only where it means something.",
    preview: { control: "4px", surface: "8px" },
  },
];

export type StyleId = StyleDef["id"];
export const DEFAULT_STYLE: StyleId = "classic";

/** The Glass style's material, adjustable in Settings. Percentages except blur (px). */
export interface GlassSettings {
  blur: number;
  saturation: number;
  opacity: number;
  refraction: number;
}

export const DEFAULT_GLASS: GlassSettings = { blur: 30, saturation: 190, opacity: 100, refraction: 100 };

export function glassVars(g: GlassSettings): Record<string, string> {
  return {
    "--glass-blur": `${g.blur}px`,
    "--glass-saturate": String(g.saturation / 100),
    "--glass-opacity": String(g.opacity / 100),
    "--glass-edge-k": String(g.refraction / 100),
  };
}

/** How strongly the palette colors surfaces and text, 0 to 60 (%). Applies to every style. */
export const DEFAULT_TINT = 35;

export function tintVars(t: number): Record<string, string> {
  const pct = (k: number) => `${Math.min(100, t * k).toFixed(1)}%`;
  return {
    "--tint": pct(1),
    "--tint-raised": pct(0.8),
    "--tint-sunken": pct(1.15),
    "--tint-ink": pct(0.4),
    "--tint-muted": pct(0.85),
    "--tint-glass": pct(0.5),
  };
}
