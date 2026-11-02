import { isMac } from "@/components/ui/kbd";

/**
 * The app's keyboard shortcuts, one table for both platforms. Combos use the names Kbd understands
 * ("cmd", "ctrl", "alt", "shift" plus a key), written in Apple's modifier order (⌃⌥⇧⌘) so they
 * display the way macOS menus show them. The first combo is the one shown; the rest also work.
 *
 * Sources for the choices: macOS apps toggle the sidebar with ⌃⌘S and the inspector with ⌥⌘I;
 * Windows and Linux apps follow VS Code's Ctrl+B / Ctrl+Alt+B. The rest are the usual ⌘, ⌘N ⌘F
 * ⌘1-9 ⌘[ ⌘] and full screen (⌃⌘F, F11) found in nearly every desktop app.
 */
export type ShortcutId =
  | "toggle-sidebar"
  | "toggle-inspector"
  | "settings"
  | "shortcuts"
  | "find"
  | "new"
  | "back"
  | "forward"
  | "go-1"
  | "go-2"
  | "go-3"
  | "go-4"
  | "go-5"
  | "fullscreen"
  | "zoom-in"
  | "zoom-out"
  | "zoom-reset";

export interface Shortcut {
  id: ShortcutId;
  label: string;
  group: "View" | "Navigate" | "Actions";
  mac: string[];
  other: string[];
  /** Handled by the webview itself (Tauri's zoomHotkeysEnabled); listed for the help dialog only. */
  native?: boolean;
}

const go = (n: number): Shortcut => ({
  id: `go-${n}` as ShortcutId,
  label: `Go to page ${n} in the sidebar`,
  group: "Navigate",
  mac: [`cmd+${n}`],
  other: [`ctrl+${n}`],
});

export const SHORTCUTS: Shortcut[] = [
  {
    id: "toggle-sidebar",
    label: "Show or hide the sidebar",
    group: "View",
    mac: ["ctrl+cmd+s", "cmd+b"],
    other: ["ctrl+b"],
  },
  {
    id: "toggle-inspector",
    label: "Show or hide the inspector",
    group: "View",
    mac: ["alt+cmd+i", "alt+cmd+b"],
    other: ["ctrl+alt+b"],
  },
  { id: "fullscreen", label: "Full screen", group: "View", mac: ["ctrl+cmd+f"], other: ["f11"] },
  { id: "zoom-in", label: "Zoom in", group: "View", mac: ["cmd+="], other: ["ctrl+="], native: true },
  { id: "zoom-out", label: "Zoom out", group: "View", mac: ["cmd+-"], other: ["ctrl+-"], native: true },
  { id: "zoom-reset", label: "Actual size", group: "View", mac: ["cmd+0"], other: ["ctrl+0"], native: true },
  { id: "back", label: "Back", group: "Navigate", mac: ["cmd+["], other: ["alt+left"] },
  { id: "forward", label: "Forward", group: "Navigate", mac: ["cmd+]"], other: ["alt+right"] },
  go(1),
  go(2),
  go(3),
  go(4),
  go(5),
  { id: "settings", label: "Settings", group: "Navigate", mac: ["cmd+,"], other: ["ctrl+,"] },
  { id: "new", label: "New item on this page", group: "Actions", mac: ["cmd+n"], other: ["ctrl+n"] },
  { id: "find", label: "Search on this page", group: "Actions", mac: ["cmd+f"], other: ["ctrl+f"] },
  { id: "shortcuts", label: "Keyboard shortcuts", group: "Actions", mac: ["cmd+/"], other: ["ctrl+/"] },
];

/** The combos for this platform. */
export const combosFor = (s: Shortcut, mac = isMac) => (mac ? s.mac : s.other);

/** The combo to show for an id, e.g. in a tooltip: `<IconButton shortcut={shortcutKeys("toggle-sidebar")} />`. */
export function shortcutKeys(id: ShortcutId, mac = isMac): string | undefined {
  const s = SHORTCUTS.find((x) => x.id === id);
  return s && combosFor(s, mac)[0];
}

// event.code, not event.key: ⌥ changes the character on macOS (⌥⌘I types "ˆ"), the code doesn't.
const CODES: Record<string, string> = {
  ",": "Comma",
  "/": "Slash",
  "[": "BracketLeft",
  "]": "BracketRight",
  "=": "Equal",
  "-": "Minus",
  left: "ArrowLeft",
  right: "ArrowRight",
};
const codeFor = (key: string) =>
  CODES[key] ??
  (/^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key.toUpperCase());

/** True when the event is exactly this combo: no missing or extra modifiers. */
export function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split("+");
  const key = parts.pop() ?? "";
  const want = new Set(parts);
  return (
    e.code === codeFor(key) &&
    e.metaKey === want.has("cmd") &&
    e.ctrlKey === want.has("ctrl") &&
    e.altKey === want.has("alt") &&
    e.shiftKey === want.has("shift")
  );
}

export function findShortcut(e: KeyboardEvent, mac = isMac): Shortcut | undefined {
  return SHORTCUTS.find((s) => !s.native && combosFor(s, mac).some((c) => matchesCombo(e, c)));
}
