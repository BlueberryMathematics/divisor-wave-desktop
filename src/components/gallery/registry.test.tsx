import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demos } from "./registry";

const components = Object.keys(import.meta.glob("/src/components/ui/*.tsx")).filter(
  (p) => !/\.(demo|test)\.tsx$/.test(p),
);

describe("component gallery", () => {
  it.each(components)("%s has a demo", (path) => {
    expect(demos.map((d) => d.path)).toContain(path.replace(/\.tsx$/, ".demo.tsx"));
  });

  it("has unique demo names", () => {
    const ids = demos.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  describe.each(demos.map((d) => [d.name, d] as const))("%s", (_, demo) => {
    it("ships its source and at least one example", () => {
      expect(demo.source).toContain("defineDemo");
      expect(demo.examples.length).toBeGreaterThan(0);
    });

    it.each(demo.examples.map((e) => [e.title, e] as const))("renders %s", (_, example) => {
      const { getByTestId, unmount } = render(<div data-testid="demo">{example.render()}</div>);
      expect(getByTestId("demo").childElementCount).toBeGreaterThan(0);
      unmount();
    });
  });
});
