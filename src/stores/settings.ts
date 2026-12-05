import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_ICON_SET, type IconSetId } from "@/components/icons";
import { DEFAULT_FONT_PACK } from "@/theme/fonts";
import { DEFAULT_PALETTE, type Palette } from "@/theme/palettes";
import { DEFAULT_GLASS, DEFAULT_STYLE, DEFAULT_TINT, type GlassSettings, type StyleId } from "@/theme/styles";

export type Theme = "light" | "dark" | "system";
export type AppearanceTab = "style" | "colors" | "icons" | "fonts";
export type CustomPalette = Omit<Palette, "id" | "name">;

interface SettingsState {
  theme: Theme;
  palette: string;
  style: StyleId;
  customPalette: CustomPalette;
  iconSet: IconSetId;
  fontPack: string;
  glass: GlassSettings;
  tint: number;
  appearanceTab: AppearanceTab;
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  setTheme: (theme: Theme) => void;
  setPalette: (palette: string) => void;
  setStyle: (style: StyleId) => void;
  setCustomPalette: (patch: Partial<CustomPalette>) => void;
  setIconSet: (iconSet: IconSetId) => void;
  setFontPack: (fontPack: string) => void;
  setGlass: (patch: Partial<GlassSettings>) => void;
  setTint: (tint: number) => void;
  setAppearanceTab: (tab: AppearanceTab) => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
}

export const DEFAULT_CUSTOM_PALETTE: CustomPalette = {
  hue: 200,
  chroma: 0.14,
  hue2: 280,
  neutralChroma: 0.01,
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: "system",
      palette: DEFAULT_PALETTE,
      style: DEFAULT_STYLE,
      customPalette: DEFAULT_CUSTOM_PALETTE,
      iconSet: DEFAULT_ICON_SET,
      fontPack: DEFAULT_FONT_PACK,
      glass: DEFAULT_GLASS,
      tint: DEFAULT_TINT,
      appearanceTab: "colors",
      sidebarCollapsed: false,
      inspectorOpen: true,
      setTheme: (theme) => set({ theme }),
      setPalette: (palette) => set({ palette }),
      setStyle: (style) => set({ style }),
      setCustomPalette: (patch) => set((s) => ({ customPalette: { ...s.customPalette, ...patch } })),
      setIconSet: (iconSet) => set({ iconSet }),
      setFontPack: (fontPack) => set({ fontPack }),
      setTint: (tint) => set({ tint }),
      setGlass: (patch) => set((s) => ({ glass: { ...s.glass, ...patch } })),
      setAppearanceTab: (appearanceTab) => set({ appearanceTab }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
    }),
    {
      name: "settings",
      version: 2,
      // v1 had only theme and sidebarCollapsed; the new fields take their defaults.
      migrate: (persisted, version) =>
        (version < 2 ? { ...(persisted as object) } : persisted) as SettingsState,
    },
  ),
);
