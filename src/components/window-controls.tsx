import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "@/components/icons";
import { cn } from "@/lib/utils";

const isWindows = typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent);

/**
 * Minimize, maximize and close for Windows and Linux, where the native frame is off
 * (tauri.windows.conf.json, tauri.linux.conf.json). Windows gets its flat full-height buttons
 * with the red close; Linux gets round GNOME-style ones. macOS keeps its traffic lights.
 */
export function WindowControls({ className }: { className?: string }) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    void win.isMaximized().then(setMaximized);
    void win
      .onResized(() => void win.isMaximized().then(setMaximized))
      .then((fn) => {
        unlisten = fn;
      });
    return () => unlisten?.();
  }, []);

  const win = () => getCurrentWindow();
  const buttons = [
    { label: "Minimize", icon: <Minus />, onClick: () => void win().minimize() },
    {
      label: maximized ? "Restore" : "Maximize",
      icon: maximized ? <Copy className="-scale-x-100" /> : <Square />,
      onClick: () => void win().toggleMaximize(),
    },
    { label: "Close", icon: <X />, onClick: () => void win().close(), close: true },
  ];

  return (
    <div
      data-slot="window-controls"
      className={cn("flex h-full items-center", isWindows ? "" : "gap-2 pr-2.5", className)}
    >
      {buttons.map((b) => (
        <button
          type="button"
          key={b.label}
          aria-label={b.label}
          title={b.label}
          onClick={b.onClick}
          className={cn(
            "flex items-center justify-center text-ink-muted outline-none transition-colors hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
            isWindows
              ? [
                  "h-full w-11.5 hover:bg-ink/8 active:bg-ink/14 [&_svg]:size-3.5 [&_svg]:stroke-[1.25]",
                  b.close && "hover:bg-[#c42b1c] hover:text-white active:bg-[#c42b1c]/85",
                ]
              : [
                  "size-6 rounded-full bg-ink/8 hover:bg-ink/14 [&_svg]:size-3.5 [&_svg]:stroke-2",
                  "glass:ring-1 glass:ring-rim minimal:bg-transparent",
                  b.close && "hover:bg-bad hover:text-white",
                ],
          )}
        >
          {b.icon}
        </button>
      ))}
    </div>
  );
}
