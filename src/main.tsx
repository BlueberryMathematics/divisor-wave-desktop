import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeSync } from "@/components/theme-sync";
import { isMac } from "@/components/ui/kbd";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { connectBackend } from "@/lib/backend";
import { inDesktop } from "@/lib/platform";
import { useSettings } from "@/stores/settings";
import { applyAppearance } from "@/theme/apply";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

const router = createRouter({ routeTree, defaultPreload: "intent", scrollRestoration: true });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// Before the first render, so the window never flashes the default theme.
applyAppearance(useSettings.getState());
// The page draws its own title bar: under macOS's traffic lights ("Overlay" in tauri.conf.json),
// or with its own buttons where the frame is off (tauri.windows/linux.conf.json).
if (inDesktop) document.documentElement.dataset.titlebar = isMac ? "overlay" : "custom";
void connectBackend();

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

createRoot(root).render(
  <StrictMode>
    <ThemeSync />
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>
    <Toaster />
  </StrictMode>,
);
