import { beforeEach, describe, expect, it } from "vitest";
import { expectedSeconds, recordRender, renderProgress } from "./render-estimate";

describe("render estimate", () => {
  beforeEach(() => localStorage.clear());

  it("has no estimate before the first render", () => {
    expect(expectedSeconds("2", 1000)).toBeNull();
  });

  it("scales the last rate to the new grid", () => {
    recordRender("2", 10_000, 5);
    expect(expectedSeconds("2", 40_000)).toBe(20);
  });

  it("caps a known estimate at 95 and eases an unknown one below 90", () => {
    expect(renderProgress(10, 20)).toBe(50);
    expect(renderProgress(60, 20)).toBe(95);
    expect(renderProgress(1000, null)).toBeLessThanOrEqual(90);
    expect(renderProgress(5, null)).toBeGreaterThan(0);
  });
});
