import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tex } from "@/components/tex";
import { DEFAULT_PARAMS, gridPoints, MAX_POINTS } from "./divisor";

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
