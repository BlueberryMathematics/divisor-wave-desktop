import { afterEach, describe, expect, it, vi } from "vitest";
import { useBackend } from "./backend";
import {
  batchLabel,
  byline,
  type Candidate,
  defaultPicks,
  guessKind,
  guessMine,
  paperFilePath,
  papers,
  pickFiles,
} from "./papers";

describe("guessKind", () => {
  it.each([
    ["2401.01234", "arxiv"],
    ["arXiv:2401.01234v2", "arxiv"],
    ["math/0601001", "arxiv"],
    ["https://arxiv.org/pdf/2401.01234.pdf", "arxiv"],
    ["https://github.com/BlueberryMathematics/divisor-wave", "github"],
    ["https://oeis.org/A000292", "oeis"],
    ["A287324", "oeis"],
    ["https://dspace.mit.edu/handle/1721.1/1", "url"],
    ["  ", null],
  ])("%s -> %s", (link, kind) => expect(guessKind(link)).toBe(kind));
});

describe("guessMine", () => {
  it("knows Leo's GitHub orgs and OEIS", () => {
    expect(guessMine("https://github.com/BlueberryMathematics/divisor-wave", false)).toBe(true);
    expect(guessMine("https://github.com/someone/else", true)).toBe(false);
    expect(guessMine("A000292", false)).toBe(true);
    expect(guessMine("2401.01234", true)).toBe(true);
  });
});

describe("viewer helpers", () => {
  const files = [
    { name: "legacy/a.pdf", kind: "pdf" as const },
    { name: "new/a.pdf", kind: "pdf" as const },
    { name: "new/a.tex", kind: "tex" as const },
  ];

  it("picks the first file of each kind unless one is chosen", () => {
    expect(pickFiles(files)).toEqual({ pdf: files[0], tex: files[2] });
    expect(pickFiles(files, { pdf: "new/a.pdf" }).pdf).toBe(files[1]);
    expect(pickFiles(files, { pdf: "gone.pdf" }).pdf).toBe(files[0]);
    expect(pickFiles([]).pdf).toBeUndefined();
  });

  it("encodes each path segment of a file name, not the slashes", () => {
    expect(paperFilePath("gh-x", "new dir/a#1.tex")).toBe("/api/papers/gh-x/file/new%20dir/a%231.tex");
  });

  it("shortens long author lists", () => {
    expect(byline({ authors: ["A", "B", "C", "D"], year: 2024 })).toBe("A et al. · 2024");
    expect(byline({ authors: [], year: null })).toBe("");
  });

  it("says where a batch stands", () => {
    expect(batchLabel({ state: "queued", n: 2 })).toBe("Queued, waiting for tester");
    expect(batchLabel({ state: "queued", n: 2 }, true)).toBe("Queued, ingesting here");
    expect(batchLabel({ state: "done", n: 3, added: 2, duplicates: 1 })).toBe(
      "In the lab: 2 of 3 added, 1 already there",
    );
  });

  it("ticks parsing functions by default", () => {
    const c = (index: number, parses: boolean, fn: boolean): Candidate => ({
      index,
      raw: "",
      lhs: "",
      latex: "",
      parses,
      function: fn,
      error: "",
      file: "paper.tex",
    });
    expect([...defaultPicks([c(0, true, true), c(1, true, false), c(2, false, false)])]).toEqual([0]);
  });
});

describe("upload", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("leaves the multipart content type to the browser", async () => {
    useBackend.setState({ status: { state: "ready", url: "http://b", token: "t" } });
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: "pdf-x" }), { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    await papers.upload(new File(["%PDF"], "x.pdf"), { mine: true });
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new Headers(init.headers).get("Content-Type")).toBeNull();
    expect((init.body as FormData).get("mine")).toBe("true");
  });
});
