import { describe, expect, it } from "vitest";
import { ago, sortHypotheses, splitTex, toneOf } from "./lab";

describe("splitTex", () => {
  it("splits inline and display math", () => {
    expect(splitTex("a $x^2$ b $$\\sum k$$ c")).toEqual([
      { kind: "text", text: "a " },
      { kind: "math", text: "x^2", block: false },
      { kind: "text", text: " b " },
      { kind: "math", text: "\\sum k", block: true },
      { kind: "text", text: " c" },
    ]);
  });

  it("leaves a lone dollar as text", () => {
    expect(splitTex("costs $5 total")).toEqual([{ kind: "text", text: "costs $5 total" }]);
  });
});

describe("lab helpers", () => {
  it("formats ages", () => {
    const now = Date.parse("2026-11-29T12:00:00Z");
    expect(ago("2026-11-29T11:57:00Z", now)).toBe("3 min ago");
    expect(ago(null, now)).toBe("never");
  });

  it("puts supported hypotheses first and refuted last", () => {
    const sorted = sortHypotheses([{ status: "refuted" }, { status: "open" }, { status: "supported" }]);
    expect(sorted.map((h) => h.status)).toEqual(["supported", "open", "refuted"]);
    expect(toneOf("Supported")).toBe("good");
  });
});
