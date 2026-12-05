import { describe, expect, it } from "vitest";
import { howLabel } from "./duplicate-review";

describe("howLabel", () => {
  it("names each relation", () => {
    expect(howLabel({ how: "form", factor: 1, exponent: 1 })).toBe("Same form (up to β, m)");
    expect(howLabel({ how: "values", factor: 1, exponent: 1 })).toBe("Same values");
    expect(howLabel({ how: "scaled", factor: 3, exponent: 1 })).toBe("|f| = 3 · |g|");
    expect(howLabel({ how: "power", factor: 1.0000000002, exponent: -2 })).toBe("|f| = |g|^-2");
    expect(howLabel({ how: "power", factor: 0.5, exponent: 0.5 })).toBe("|f| = 0.5000 · |g|^0.5000");
    expect(howLabel({ how: "linked", factor: null, exponent: null })).toBe("Linked through another member");
  });
});
