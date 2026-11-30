import { describe, expect, it } from "vitest";
import { useBackend } from "./backend";
import { lab, oeisUrl, originRef, parseAnums } from "./lab";

describe("parseAnums", () => {
  it("pads, dedupes and expands short ranges", () => {
    expect(parseAnums("A40, a000040 287324")).toEqual(["A000040", "A287324"]);
    expect(parseAnums("A287324-A287326")).toEqual(["A287324", "A287325", "A287326"]);
  });

  it("rejects junk and huge ranges", () => {
    expect(parseAnums("primes")).toBeNull();
    expect(parseAnums("A1-A999")).toBeNull();
    expect(parseAnums("A9-A1")).toBeNull();
  });
});

describe("originRef", () => {
  it("links A-numbers and URLs, and papers to the library", () => {
    expect(originRef("oeis", "a287324")).toEqual({ text: "A287324", href: oeisUrl("A287324") });
    expect(originRef("mine", "https://example.org/p.pdf")?.href).toBe("https://example.org/p.pdf");
    expect(originRef("paper", "arxiv-2301-01234")).toEqual({ text: "arxiv-2301-01234", paperId: "arxiv-2301-01234" });
    expect(originRef("mine", "mine-tetra-1a2b3c")?.paperId).toBe("mine-tetra-1a2b3c");
  });

  it("keeps other refs as text and drops an empty one", () => {
    expect(originRef("generated", "run 12")).toEqual({ text: "run 12" });
    expect(originRef("generated", "")).toBeNull();
  });
});

describe("lab.formulas", () => {
  it("sends the origin filter as a comma list and mine as a string", async () => {
    const calls: string[] = [];
    const real = globalThis.fetch;
    useBackend.getState().set({ state: "ready", url: "http://127.0.0.1:1", token: "t" });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return new Response("[]", { headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    try {
      await lab.formulas({ origin: ["mine", "paper"] });
      await lab.formulas({});
      await lab.oeisList({ mine: false });
    } finally {
      globalThis.fetch = real;
      useBackend.getState().set({ state: "starting" });
    }
    const params = calls.map((c) => new URL(c).searchParams);
    expect(params.map((p) => p.get("origin"))).toEqual(["mine,paper", null, null]);
    expect(params[2]?.get("mine")).toBe("false");
  });
});
