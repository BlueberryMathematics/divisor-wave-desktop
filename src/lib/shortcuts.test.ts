import { describe, expect, it } from "vitest";
import { findShortcut, matchesCombo, SHORTCUTS, shortcutKeys } from "./shortcuts";

const key = (
  code: string,
  mods: Partial<Record<"metaKey" | "ctrlKey" | "altKey" | "shiftKey", boolean>> = {},
) => new KeyboardEvent("keydown", { code, ...mods });

describe("shortcuts", () => {
  it("matches by physical key, so ⌥ changing the character doesn't break ⌥⌘I", () => {
    expect(matchesCombo(key("KeyI", { metaKey: true, altKey: true }), "alt+cmd+i")).toBe(true);
  });

  it("needs the exact modifiers", () => {
    expect(matchesCombo(key("KeyB", { metaKey: true, shiftKey: true }), "cmd+b")).toBe(false);
    expect(matchesCombo(key("KeyB", { metaKey: true }), "cmd+b")).toBe(true);
  });

  it("picks the platform's combos", () => {
    expect(findShortcut(key("KeyS", { metaKey: true, ctrlKey: true }), true)?.id).toBe("toggle-sidebar");
    expect(findShortcut(key("KeyB", { ctrlKey: true }), false)?.id).toBe("toggle-sidebar");
    expect(findShortcut(key("KeyB", { ctrlKey: true }), true)).toBeUndefined();
    expect(findShortcut(key("ArrowLeft", { altKey: true }), false)?.id).toBe("back");
    expect(findShortcut(key("BracketLeft", { metaKey: true }), true)?.id).toBe("back");
    expect(findShortcut(key("Comma", { metaKey: true }), true)?.id).toBe("settings");
  });

  it("leaves the webview's own zoom keys alone", () => {
    expect(findShortcut(key("Equal", { metaKey: true }), true)).toBeUndefined();
  });

  it("has no combo bound twice on a platform", () => {
    for (const mac of [true, false]) {
      const all = SHORTCUTS.flatMap((s) => (mac ? s.mac : s.other));
      expect(new Set(all).size).toBe(all.length);
    }
    expect(shortcutKeys("toggle-sidebar", true)).toBe("ctrl+cmd+s");
  });
});
