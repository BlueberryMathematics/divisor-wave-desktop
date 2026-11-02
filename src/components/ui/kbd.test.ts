import { describe, expect, it } from "vitest";
import { formatKeys } from "./kbd";

describe("formatKeys", () => {
  it("uses symbols on macOS", () => {
    expect(formatKeys("mod+shift+k", true)).toEqual(["⌘", "⇧", "K"]);
  });

  it("uses names elsewhere", () => {
    expect(formatKeys("mod+shift+k", false)).toEqual(["Ctrl", "Shift", "K"]);
  });

  it("title-cases unknown multi-letter keys and ignores spacing", () => {
    expect(formatKeys(" alt + f4 ", false)).toEqual(["Alt", "F4"]);
    expect(formatKeys("pageup", false)).toEqual(["Pageup"]);
  });
});
