import { useEffect } from "react";
import { syncAppIcon } from "@/components/app-icon";
import { useSettings } from "@/stores/settings";
import { applyAppearance } from "@/theme/apply";

/** Outside the desktop shell (a browser or an Edge/Chrome --app window) the OS title bar takes its colour
 * from <meta name="theme-color">, so match it to the app's background instead of the OS accent. */
function syncThemeColor() {
  const bg = getComputedStyle(document.body).backgroundColor;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = bg;
}

/** Keeps <html> in step with the appearance settings and, for "system", the OS. */
export function ThemeSync() {
  const theme = useSettings((s) => s.theme);
  const palette = useSettings((s) => s.palette);
  const style = useSettings((s) => s.style);
  const customPalette = useSettings((s) => s.customPalette);
  const fontPack = useSettings((s) => s.fontPack);
  const glass = useSettings((s) => s.glass);
  const tint = useSettings((s) => s.tint);

  useEffect(() => {
    // The Dock icon follows the mode too, so a system light/dark switch repaints it.
    const apply = () => {
      applyAppearance({ theme, palette, style, customPalette, fontPack, glass, tint });
      syncAppIcon();
      syncThemeColor();
    };
    apply();
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme, palette, style, customPalette, fontPack, glass, tint]);

  return null;
}
