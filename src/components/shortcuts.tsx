import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { create } from "zustand";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useInspector } from "@/components/ui/inspector";
import { Kbd } from "@/components/ui/kbd";
import { inDesktop } from "@/lib/platform";
import { combosFor, findShortcut, SHORTCUTS, type ShortcutId } from "@/lib/shortcuts";
import { useSettings } from "@/stores/settings";

const useShortcutsDialog = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

async function toggleFullscreen() {
  if (inDesktop) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    await win.setFullscreen(!(await win.isFullscreen()));
  } else if (document.fullscreenElement) {
    await document.exitFullscreen();
  } else {
    await document.documentElement.requestFullscreen();
  }
}

/**
 * Listens for the app-wide shortcuts in lib/shortcuts.ts. Page-specific ones find their target by
 * attribute: ⌘N clicks `[data-shortcut="new"]` and ⌘F focuses `[data-shortcut="find"]`, so a page
 * opts in by tagging its button or search field. Without one, the key falls through untouched.
 */
export function GlobalShortcuts({ routes }: { routes: string[] }) {
  const router = useRouter();

  useEffect(() => {
    // Returning false means "not handled here", so the key keeps its default behavior.
    const run: Record<ShortcutId, () => unknown> = {
      "toggle-sidebar": () => useSettings.getState().toggleSidebar(),
      "toggle-inspector": () => {
        if (useInspector.getState().count === 0) return false;
        useSettings.getState().toggleInspector();
      },
      settings: () => void router.navigate({ to: "/settings" }),
      shortcuts: () => useShortcutsDialog.getState().setOpen(!useShortcutsDialog.getState().open),
      find: () => {
        const el = document.querySelector<HTMLInputElement>('[data-shortcut="find"]');
        if (!el) return false;
        el.focus();
        el.select?.();
      },
      new: () => {
        const el = document.querySelector<HTMLElement>('[data-shortcut="new"]');
        if (!el) return false;
        el.click();
      },
      back: () => router.history.back(),
      forward: () => router.history.forward(),
      "go-1": () => go(0),
      "go-2": () => go(1),
      "go-3": () => go(2),
      "go-4": () => go(3),
      "go-5": () => go(4),
      fullscreen: () => void toggleFullscreen(),
      "zoom-in": () => false,
      "zoom-out": () => false,
      "zoom-reset": () => false,
    };
    const go = (i: number) => {
      const to = routes[i];
      if (!to) return false;
      void router.navigate({ to });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const shortcut = findShortcut(e);
      if (shortcut && run[shortcut.id]() !== false) e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router, routes]);

  return <ShortcutsDialog />;
}

/** Every shortcut, grouped, in this platform's keys. Opens with ⌘/ (Ctrl+/). */
function ShortcutsDialog() {
  const { open, setOpen } = useShortcutsDialog();
  const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Defined in src/lib/shortcuts.ts.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-5 pb-5">
          {groups.map((group) => (
            <section key={group} className="flex flex-col gap-1">
              <h3 className="pb-1 text-xs font-medium text-ink-muted">{group}</h3>
              {SHORTCUTS.filter((s) => s.group === group).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-4 py-1 text-sm">
                  <span>{s.label}</span>
                  <span className="flex items-center gap-2">
                    {combosFor(s).map((c, i) => (
                      <span key={c} className="flex items-center gap-2">
                        {i > 0 && <span className="text-xs text-ink-muted">or</span>}
                        <Kbd keys={c} />
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
