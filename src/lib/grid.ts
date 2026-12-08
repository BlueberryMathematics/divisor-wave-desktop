import { ApiError, apiFetch } from "@/lib/backend";
import type { Colormap, PlotParams } from "@/lib/divisor";

export interface Grid {
  nx: number;
  ny: number;
  x: [number, number];
  y: [number, number];
  z: [number, number];
  /** Sample positions when the grid isn't evenly spaced (Pole detail). */
  xs?: number[];
  ys?: number[];
  title: string;
  /** Axis names, x then y then height. Older saved grids have none: the complex plane's. */
  axes?: [string, string, string];
  log: boolean;
  luts: Record<Colormap, number[]>;
  /** Heights, row-major ny x nx (row = Im, column = Re). */
  W: Float32Array;
  /** Γ-normalized values for "Color by Γ pattern", same layout. */
  G: Float32Array | null;
  /** The bytes as received, to store with a gallery plot. */
  raw: ArrayBuffer;
  /** "shape": every plot type that isn't a height over (x, y). W colors it; X, Y, Z place each sample. */
  kind?: "shape";
  shape?: "curve" | "surface";
  /** Axes drawn around a shape: flat x/y, flat polar, or a 3D box. */
  frame?: "xy" | "polar" | "box";
  /** Color range of W. */
  c?: [number, number];
  /** Box proportions, x y z. */
  aspect?: [number, number, number];
  /** The height slider scales z. */
  lift?: boolean;
  /** Always shaded, as matplotlib shades it. */
  lit?: boolean;
  /** Complex polar as a ring: Re z marked around it at these angles, Im z across [inner, outer]. */
  ring?: { angles: number[]; labels: string[]; inner: number; outer: number };
  X?: Float32Array;
  Y?: Float32Array;
  Z?: Float32Array;
}

/** The surface a matplotlib render would draw, computed by the backend, for the GPU renderer. */
export async function fetchGrid(params: PlotParams): Promise<Grid> {
  const res = await apiFetch("/api/grid", { method: "POST", body: JSON.stringify(params) });
  if (!res.ok) throw new ApiError(res.status, await res.text());
  return parseGrid(await res.arrayBuffer());
}

/** A saved GPU plot's grid (the backend recomputes it if the file is gone). */
export async function fetchSavedGrid(plotId: string): Promise<Grid> {
  const res = await apiFetch(`/api/plots/${plotId}/grid`);
  if (!res.ok) throw new ApiError(res.status, await res.text());
  return parseGrid(await res.arrayBuffer());
}

export function parseGrid(buf: ArrayBuffer): Grid {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const size = head.nx * head.ny;
  const floats = new Float32Array(buf, 4 + n);
  if (head.kind === "shape") {
    const part = (i: number) => floats.subarray(i * size, (i + 1) * size);
    return { ...head, W: part(0), X: part(1), Y: part(2), Z: part(3), G: null, raw: buf };
  }
  return {
    ...head,
    W: floats.subarray(0, size),
    G: head.gamma ? floats.subarray(size, 2 * size) : null,
    raw: buf,
  };
}
