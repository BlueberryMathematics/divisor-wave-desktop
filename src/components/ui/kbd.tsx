import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const MAC_SYMBOLS: Record<string, string> = {
  mod: "⌘",
  cmd: "⌘",
  ctrl: "⌃",
  alt: "⌥",
  option: "⌥",
  shift: "⇧",
  enter: "↩",
  backspace: "⌫",
  esc: "Esc",
  tab: "⇥",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

const OTHER_NAMES: Record<string, string> = {
  mod: "Ctrl",
  cmd: "Ctrl",
  ctrl: "Ctrl",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  enter: "Enter",
  backspace: "Backspace",
  esc: "Esc",
  tab: "Tab",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** "mod+shift+k" -> ["⌘", "⇧", "K"] on macOS, ["Ctrl", "Shift", "K"] elsewhere. */
export function formatKeys(combo: string, mac = isMac): string[] {
  const names = mac ? MAC_SYMBOLS : OTHER_NAMES;
  return combo
    .split("+")
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean)
    .map((k) => names[k] ?? (k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1)));
}

// Classic: a keycap. Glass: a frosted square, as in Spotlight. Minimal: just the glyph.
const keyStyles = [
  "inline-flex h-5 min-w-5 items-center justify-center rounded border border-b-2 bg-surface-raised px-1 font-sans text-[11px] font-medium text-ink-muted",
  "glass:h-6 glass:min-w-6 glass:rounded-md glass:border-0 glass:bg-ink/8 glass:text-xs glass:text-ink/70",
  "minimal:h-auto minimal:min-w-0 minimal:border-0 minimal:bg-transparent minimal:px-0 minimal:font-mono minimal:text-ink-muted/80",
].join(" ");

/** A key or shortcut. `keys="mod+k"` renders the platform's names; children render as-is. */
export function Kbd({ keys, className, children, ...props }: ComponentProps<"kbd"> & { keys?: string }) {
  if (!keys) {
    return (
      <kbd data-slot="kbd" className={cn(keyStyles, className)} {...props}>
        {children}
      </kbd>
    );
  }
  const parts = formatKeys(keys);
  return (
    <kbd
      data-slot="kbd"
      className={cn("inline-flex items-center gap-0.5", className)}
      aria-label={parts.join(" ")}
      {...props}
    >
      {parts.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a combo can repeat a key and never reorders
        <kbd key={i} className={keyStyles}>
          {part}
        </kbd>
      ))}
    </kbd>
  );
}
