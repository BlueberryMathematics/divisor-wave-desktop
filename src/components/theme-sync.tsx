import { useEffect } from "react";
import { syncAppIcon } from "@/components/app-icon";
import { useSettings } from "@/stores/settings";
import { applyAppearance } from "@/theme/apply";

/** Keeps <html> in step with the appearance settings and, for "system", the OS. */
export function ThemeSync() {
  const theme = useSettings((s) => s.theme);
  const palette = useSettings((s) => s.palette);
  const style = useSettings((s) => s.style);
  const customPalette = useSettings((s) => s.customPalette);
  const fontPack = useSettings((s) => s.fontPack);

  useEffect(() => {
    // The Dock icon follows the mode too, so a system light/dark switch repaints it.
    const apply = () => {
      applyAppearance({ theme, palette, style, customPalette, fontPack });
      syncAppIcon();
    };
    apply();
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme, palette, style, customPalette, fontPack]);

  return null;
}
