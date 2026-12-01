import { afterEach, describe, expect, it, vi } from "vitest";
import { useBackend } from "./backend";
import {
  derivationRoots,
  describeDerivation,
  fmtError,
  identities,
  plottable,
  statusTone,
} from "./identities";

afterEach(() => vi.unstubAllGlobals());

describe("identities", () => {
  it("formats errors", () => {
    expect(fmtError(null)).toBe("n/a");
    expect(fmtError(0)).toBe("0");
    expect(fmtError(2.5)).toBe("2.50");
    expect(fmtError(1.2e-25)).toBe("1.2e-25");
  });

  it("maps status to a tone", () => {
    expect(statusTone("verified")).toBe("good");
    expect(statusTone("failed")).toBe("bad");
    expect(statusTone("unverified")).toBe("warn");
    expect(statusTone("definition")).toBe("neutral");
  });

  it("strips sizing for the plot page", () => {
    expect(plottable(String.raw`\left|\sin z\right|`)).toBe(String.raw`|\sin z|`);
  });

  it("sends filters as query params", async () => {
    useBackend.setState({ status: { state: "ready", url: "http://b", token: "t" } });
    const fetch = vi.fn(
      async () => new Response(JSON.stringify({ items: [], tags: [], counts: {}, total: 0 })),
    );
    vi.stubGlobal("fetch", fetch);
    await identities.list({ q: "gamma", status: "failed", tag: "sine product" });
    const url = String((fetch.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain("/api/identities?q=gamma&tag=sine+product&status_=failed");
  });
});

describe("derivations", () => {
  const tree = {
    op: "log",
    args: {},
    parents: [{ op: "subst", args: { var: "z", to: "2z" }, parents: ["weierstrass-sin"] }],
  };
  it("describes a tree in one line", () => {
    expect(describeDerivation(tree)).toBe("log · [subst→2z · weierstrass-sin]");
  });
  it("finds the roots", () => {
    expect(derivationRoots({ op: "mul", args: {}, parents: [tree, "reflection"] })).toEqual([
      "weierstrass-sin",
      "reflection",
    ]);
  });
});
