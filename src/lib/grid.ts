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
  return {
    ...head,
    W: floats.subarray(0, size),
    G: head.gamma ? floats.subarray(size, 2 * size) : null,
    raw: buf,
  };
}
