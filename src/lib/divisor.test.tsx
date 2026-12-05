import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tex } from "@/components/tex";
import {
  activePreset,
  DEFAULT_PARAMS,
  gridPoints,
  MAX_POINTS,
  SCALE_CHOICES,
  scaleChoice,
  VIEW_PRESETS,
  viewSummary,
  withScale,
} from "./divisor";

describe("gridPoints", () => {
  it("counts points across both ranges", () => {
    expect(gridPoints({ xmin: 2, xmax: 4, ymin: -1, ymax: 1, resolution: 0.5 })).toBe(16);
  });

  it("keeps the defaults under the backend's cap", () => {
    expect(gridPoints(DEFAULT_PARAMS)).toBeLessThan(MAX_POINTS);
  });

  it("treats a zero step as unbounded", () => {
    expect(gridPoints({ ...DEFAULT_PARAMS, resolution: 0 })).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("Tex", () => {
  it("renders LaTeX and survives bad input", () => {
    const { container, rerender } = render(<Tex>{String.raw`\frac{\pi z}{k}`}</Tex>);
    expect(container.querySelector(".katex")).not.toBeNull();
    rerender(<Tex>{String.raw`\frac{`}</Tex>);
    expect(container.textContent).toContain("\\frac{");
  });
});

describe("scale choice", () => {
  it("round-trips every choice through normalize + scale", () => {
    for (const { value } of SCALE_CHOICES) expect(scaleChoice(withScale(value))).toBe(value);
  });
  it("keeps saved params on Γ normalize by default", () => {
    expect(scaleChoice(DEFAULT_PARAMS)).toBe("gamma");
    expect(scaleChoice({ normalize: false, scale: "auto" })).toBe("raw");
  });
});

describe("view presets", () => {
  it("poles preset sets tall + lit, and the active preset follows the params", () => {
    const poles = VIEW_PRESETS.find((v) => v.id === "poles");
    expect(poles?.patch).toEqual({ height: 3, lighting: true });
    expect(activePreset({ ...DEFAULT_PARAMS, ...poles?.patch })).toBe("poles");
    expect(activePreset(DEFAULT_PARAMS)).toBe("flat");
    expect(activePreset({ ...DEFAULT_PARAMS, height: 2 })).toBeNull();
  });
  it("summarises the view a gallery plot was made with", () => {
    expect(viewSummary({ ...DEFAULT_PARAMS, height: 3, lighting: true })).toBe("Γ · H3 · lit");
    expect(viewSummary({ ...DEFAULT_PARAMS, ...withScale("log"), mode: "2d", height: 3 })).toBe("Log");
  });
});
