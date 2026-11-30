import { useCallback, useEffect, useState } from "react";
import { api, apiFetch, useBackend } from "./backend";

/** Mirrors `FunctionInfo` in backend/src/app_backend/divisor_api.py. */
export interface FunctionInfo {
  id: string;
  name: string;
  latex: string;
  term: string;
  user: boolean;
}

export type Colormap = "prism" | "jet" | "plasma" | "viridis" | "magma";

/** Mirrors `PlotRequest` in backend/src/app_backend/divisor/render.py. */
export interface PlotParams {
  /** A library or user id, "custom" (plots `latex`), or "lab:<id>". */
  function: string;
  latex: string | null;
  mode: "2d" | "3d";
  normalize: boolean;
  colormap: Colormap;
  resolution: number;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  elev: number;
  azim: number;
  m: number | null;
  beta: number | null;
  col_normalize: boolean;
  power_stretch: number;
}

export interface Plot {
  id: string;
  title: string;
  created: string;
  params: PlotParams;
}

export interface UserFunction {
  id: string;
  name: string;
  latex: string;
  defaults: { m: number; beta: number };
}

export interface Validation {
  ok: boolean;
  message: string;
  code: string;
  /** Set when validating with `expr`: a "term" can be saved as a user function, an "expr" can't. */
  mode?: "term" | "expr" | "";
}

export interface Coefficients {
  m: number | null;
  beta: number | null;
  samples: number;
  note: string;
}

export const COLORMAPS: Colormap[] = ["viridis", "plasma", "magma", "jet", "prism"];

export const DEFAULT_PARAMS: PlotParams = {
  function: "2",
  latex: null,
  mode: "3d",
  normalize: true,
  colormap: "jet",
  resolution: 0.15,
  xmin: 2,
  xmax: 20,
  ymin: -5,
  ymax: 5,
  elev: 30,
  azim: -70,
  m: null,
  beta: null,
  col_normalize: false,
  power_stretch: 1,
};

/** Same cap as the backend's MAX_POINTS, so the form can say so before sending. */
export const MAX_POINTS = 400_000;

export function gridPoints(p: Pick<PlotParams, "xmin" | "xmax" | "ymin" | "ymax" | "resolution">): number {
  if (p.resolution <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(0, (p.xmax - p.xmin) / p.resolution) * Math.max(0, (p.ymax - p.ymin) / p.resolution);
}

export const renderPlot = (params: PlotParams) =>
  api<Plot>("/api/plots", { method: "POST", body: JSON.stringify(params) });

/** Stops the render in progress (the backend kills its process); the render call then fails with 409. */
export const stopRender = () => api<{ stopped: boolean }>("/api/plots/cancel", { method: "POST" });

export const fitCoefficients = (p: PlotParams) =>
  api<Coefficients>("/api/coefficients", {
    method: "POST",
    body: JSON.stringify({
      function: p.function,
      latex: p.latex,
      normalize: p.normalize,
      xmin: p.xmin,
      xmax: p.xmax,
      ymin: p.ymin,
      ymax: p.ymax,
    }),
  });

/** `expr` also accepts whole expressions in z, not just product terms in k. */
export const validateLatex = (latex: string, expr = false) =>
  api<Validation>("/api/functions/validate", { method: "POST", body: JSON.stringify({ latex, expr }) });

/** Loads `path` once the backend is ready; `reload` fetches it again. */
export function useApi<T>(path: string) {
  const ready = useBackend((s) => s.status.state === "ready");
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!ready) return;
    api<T>(path).then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e) => setError(String(e)),
    );
  }, [path, ready]);

  useEffect(reload, [reload]);
  return { data, error, reload, ready };
}

/** An object URL for a plot's PNG. Images need the auth header, so they can't be plain `src` URLs. */
export function usePlotImage(plotId: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!plotId) {
      setUrl(null);
      return;
    }
    let objectUrl: string | null = null;
    let cancelled = false;
    apiFetch(`/api/plots/${plotId}/image`)
      .then((res) => res.blob())
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setUrl(null));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [plotId]);
  return url;
}
