import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_PARAMS } from "@/lib/divisor";
import { idQuery, labQuery, pickerFor, selection } from "@/lib/plot-source";
import { usePlot } from "./plot";

const sieve = { id: 1399, name: "Q Prime-Power Sieve III", latex: String.raw`\sin(\pi z)^3` };

describe("plot picker", () => {
  beforeEach(() => {
    localStorage.clear();
    usePlot.setState({
      params: DEFAULT_PARAMS,
      picker: { source: "library", library: "2", custom: "", lab: null },
    });
  });

  it("points the params at each source and restores its last pick", () => {
    const { pick } = usePlot.getState();
    pick({ source: "library", library: "5" });
    usePlot.getState().set({ m: 0.3 });
    pick({ source: "lab", lab: sieve });
    expect(usePlot.getState().params).toMatchObject({ function: "lab:1399", latex: sieve.latex, m: null });

    pick({ source: "custom", custom: String.raw`\Gamma(z)` });
    expect(usePlot.getState().params).toMatchObject({ function: "custom", latex: String.raw`\Gamma(z)` });

    pick({ source: "library" });
    expect(usePlot.getState().params).toMatchObject({ function: "5", latex: null });
    pick({ source: "lab" });
    expect(usePlot.getState().params.function).toBe("lab:1399");
  });

  it("keeps m and β while editing the same custom formula", () => {
    const { pick, set } = usePlot.getState();
    pick({ source: "custom", custom: "z" });
    set({ m: 0.5 });
    pick({ custom: "z^2" });
    expect(usePlot.getState().params).toMatchObject({ latex: "z^2", m: 0.5 });
  });

  it("leaves the params alone when a source has nothing picked", () => {
    usePlot.getState().pick({ source: "lab" });
    expect(usePlot.getState().params.function).toBe("2");
    expect(selection(usePlot.getState().picker)).toBeNull();
  });

  it("sends and reads back a formula from another collection", () => {
    const wave = { id: 3, name: "Wave", latex: "z", repo: "LeoBorcherding/more-lab" };
    usePlot.getState().pick({ source: "lab", lab: wave });
    expect(usePlot.getState().params.function).toBe("lab:LeoBorcherding/more-lab#3");
    expect(
      pickerFor(
        { ...DEFAULT_PARAMS, function: "lab:LeoBorcherding/more-lab#3", latex: "z" },
        usePlot.getState().picker,
        "Lab #3: Wave",
      ).lab,
    ).toEqual(wave);
  });

  it("rebuilds the picker from a gallery plot", () => {
    usePlot
      .getState()
      .load(
        { ...DEFAULT_PARAMS, function: "lab:1399", latex: sieve.latex },
        "p1",
        "Lab #1399: Q Prime-Power Sieve III",
      );
    expect(usePlot.getState().picker).toMatchObject({ source: "lab", lab: sieve });
    usePlot.getState().load({ ...DEFAULT_PARAMS, function: "custom", latex: "z" }, "p2");
    expect(usePlot.getState().picker).toMatchObject({ source: "custom", custom: "z", lab: sieve });
    const prev = usePlot.getState().picker;
    expect(pickerFor({ ...DEFAULT_PARAMS, function: "u3" }, prev)).toMatchObject({
      source: "library",
      library: "u3",
    });
  });

  it("restores scale, height and lighting from a gallery plot, and defaults them on older plots", () => {
    usePlot
      .getState()
      .load({ ...DEFAULT_PARAMS, scale: "soft", normalize: false, height: 3, lighting: true }, "p3");
    expect(usePlot.getState().params).toMatchObject({ scale: "soft", height: 3, lighting: true });
    const { scale, height, lighting, color_by, ...old } = DEFAULT_PARAMS;
    usePlot.getState().load({ ...old, normalize: true } as typeof DEFAULT_PARAMS, "p4");
    expect(usePlot.getState().params).toMatchObject({
      scale: "auto",
      height: 1,
      lighting: false,
      color_by: "height",
    });
  });

  it("reset keeps the picked function", () => {
    usePlot.getState().pick({ source: "custom", custom: "z" });
    usePlot.getState().set({ resolution: 1 });
    usePlot.getState().reset();
    expect(usePlot.getState().params).toMatchObject({ function: "custom", latex: "z", resolution: 0.15 });
  });
});

describe("lab search helpers", () => {
  it("reads an id out of the search box", () => {
    expect(idQuery("#1399")).toBe(1399);
    expect(idQuery(" 42 ")).toBe(42);
    expect(idQuery("sieve 3")).toBeNull();
  });

  it("only sends the filters that are set", () => {
    expect(labQuery({ q: "", origin: "mine,paper", limit: 100, offset: 200 })).toBe(
      "/api/lab/formulas?db=collection&limit=100&offset=200&origin=mine%2Cpaper",
    );
  });
});
