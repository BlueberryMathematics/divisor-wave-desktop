import { describe, expect, it } from "vitest";
import { cn, formatBytes } from "./utils";

describe("cn", () => {
  it("merges conflicting tailwind classes, last wins", () => {
    expect(cn("px-2 py-1", false && "hidden", "px-4")).toBe("py-1 px-4");
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [1536, "1.5 KB"],
    [32 * 1024 ** 3, "32 GB"],
  ])("%d -> %s", (n, out) => expect(formatBytes(n)).toBe(out));
});
