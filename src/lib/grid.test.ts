import { afterEach, describe, expect, it, vi } from "vitest";
import { useBackend } from "./backend";
import { DEFAULT_PARAMS, saveSnapshot, saveView } from "./divisor";
import { fetchSavedGrid, parseGrid } from "./grid";

function blob(head: object, floats: number[]): ArrayBuffer {
  let json = JSON.stringify(head);
  json += " ".repeat((4 - ((json.length + 4) % 4)) % 4);
  const buf = new ArrayBuffer(4 + json.length + floats.length * 4);
  new DataView(buf).setUint32(0, json.length, true);
  new Uint8Array(buf, 4).set(new TextEncoder().encode(json));
  new Float32Array(buf, 4 + json.length).set(floats);
  return buf;
}

const HEAD = { nx: 2, ny: 2, x: [0, 1], y: [0, 1], z: [0, 3], title: "t", log: false, luts: {} };

afterEach(() => vi.unstubAllGlobals());

describe("parseGrid", () => {
  it("splits heights and Γ colors and keeps the raw bytes", () => {
    const raw = blob({ ...HEAD, gamma: true }, [0, 1, 2, 3, 9, 8, 7, 6]);
    const g = parseGrid(raw);
    expect([...g.W]).toEqual([0, 1, 2, 3]);
    expect([...(g.G ?? [])]).toEqual([9, 8, 7, 6]);
    expect(g.raw).toBe(raw);
  });
});

describe("gallery GPU plots", () => {
  const ready = () => useBackend.setState({ status: { state: "ready", url: "http://b", token: "t" } });

  it("saves the grid with the snapshot and reopens it from the plot", async () => {
    ready();
    const raw = blob({ ...HEAD, gamma: false }, [0, 1, 2, 3]);
    const fetch = vi.fn(async (url: string) =>
      url.endsWith("/grid")
        ? new Response(raw)
        : new Response(JSON.stringify({ id: "p1", interactive: true }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetch);
    await saveSnapshot({ ...DEFAULT_PARAMS, renderer: "gpu" }, new Blob(["png"]), raw);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const form = init.body as FormData;
    expect(url).toBe("http://b/api/plots/snapshot");
    expect(form.get("grid")).toBeInstanceOf(Blob);
    expect(JSON.parse(form.get("params") as string).renderer).toBe("gpu");

    const g = await fetchSavedGrid("p1");
    expect(fetch.mock.calls[1]?.[0]).toBe("http://b/api/plots/p1/grid");
    expect([...g.W]).toEqual([0, 1, 2, 3]);
  });

  it("puts a new view on an existing plot", async () => {
    ready();
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: "p1" })));
    vi.stubGlobal("fetch", fetch);
    await saveView("p1", new Blob(["png"]), [1, 2, 3, 0, 0, 0]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://b/api/plots/p1/view");
    expect(init.method).toBe("PUT");
    expect(JSON.parse((init.body as FormData).get("camera") as string)).toEqual([1, 2, 3, 0, 0, 0]);
  });
});
