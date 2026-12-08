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

/** What is plotted against what. Mirrors `PlotType` in backend/src/app_backend/divisor/render.py. */
export type PlotType = "complex" | "cpolar" | "real2d" | "real3d" | "polar2d" | "polar3d" | "helix";

export interface PlotTypeInfo {
  value: PlotType;
  label: string;
  /** The formula's form, shown under the picker. */
  form: string;
  hint: string;
  /** One variable (a curve) or two (a surface). */
  curve: boolean;
  /** Drawn as a height over (x, y): the GPU renderer, 2D heatmap and Green's theorem apply. */
  heightField: boolean;
  /** Region labels: first axis, then second (absent for a curve). */
  axes: [string, string?];
  /** Applied when switching to this type, so the region fits its variables. */
  region: Pick<PlotParams, "xmin" | "xmax" | "ymin" | "ymax" | "resolution">;
  placeholder: string;
}

const PI = Math.PI;
const round = (v: number) => Number(v.toFixed(4));

export const PLOT_TYPES: PlotTypeInfo[] = [
  {
    value: "complex",
    label: "Complex plane",
    form: "|f(z)|, z = x + iy",
    hint: "The surface over the complex plane: write z, or x and y for its real and imaginary parts.",
    curve: false,
    heightField: true,
    axes: ["Re", "Im"],
    region: { xmin: 2, xmax: 20, ymin: -5, ymax: 5, resolution: 0.15 },
    placeholder: String.raw`\Gamma(z)  or a product term like  \beta \frac{x}{k}\sin\left(\frac{\pi z}{k}\right)`,
  },
  {
    value: "cpolar",
    label: "Complex polar",
    form: "|f(z)| on a ring",
    hint: "The complex plane bent into a ring: Re z goes once around, Im z runs across, like the polar curve with z = θ. Switch to z = re^{iθ} for true polar coordinates.",
    curve: false,
    heightField: false,
    axes: ["Re", "Im"],
    region: { xmin: 2, xmax: 20, ymin: -5, ymax: 5, resolution: 0.1 },
    placeholder: String.raw`\frac{z^2+1}{z-2}  or any function of z`,
  },
  {
    value: "real2d",
    label: "Real curve",
    form: "y = f(x)",
    hint: "A function of one real variable x, drawn as a curve. Library products use z = x.",
    curve: true,
    heightField: false,
    axes: ["x"],
    region: { xmin: 2, xmax: 20, ymin: -5, ymax: 5, resolution: 0.005 },
    placeholder: String.raw`\sin(x)  or  \sum_{n=1}^{10} \frac{\sin(n x)}{n}`,
  },
  {
    value: "real3d",
    label: "Real surface",
    form: "z = f(x, y)",
    hint: "A function of two real variables x and y, drawn as a height over the (x, y) plane.",
    curve: false,
    heightField: true,
    axes: ["x", "y"],
    region: { xmin: -5, xmax: 5, ymin: -5, ymax: 5, resolution: 0.05 },
    placeholder: String.raw`x^2 - y^2  or  \prod_{k=1}^{3}\cos(k x)\cos(k y)`,
  },
  {
    value: "polar2d",
    label: "Polar curve",
    form: "r = f(θ)",
    hint: "Radius as a function of the angle θ (radians). Write \\theta; library products use z = θ.",
    curve: true,
    heightField: false,
    axes: ["θ"],
    region: { xmin: 0, xmax: round(2 * PI), ymin: -5, ymax: 5, resolution: 0.002 },
    placeholder: String.raw`\cos(4\theta)  or  1 + \sum_{n=1}^{6}\frac{\cos(n\theta)}{n}`,
  },
  {
    value: "helix",
    label: "Polar spring",
    form: "r = f(θ), height θ",
    hint: "The polar curve wound into a spring: each turn of θ climbs, so a long range keeps every cusp apart. Write \\theta; library products use z = θ.",
    curve: true,
    heightField: false,
    axes: ["θ"],
    region: { xmin: 2, xmax: 40, ymin: -5, ymax: 5, resolution: 0.002 },
    placeholder: String.raw`2 + \cos(5\theta)  or a library product over θ = 2 to 40`,
  },
  {
    value: "polar3d",
    label: "Spherical surface",
    form: "r = f(θ, φ)",
    hint: "Radius over the sphere: θ from the z axis (0 to π), φ around it (0 to 2π). Write \\theta and \\phi.",
    curve: false,
    heightField: false,
    axes: ["θ", "φ"],
    region: { xmin: 0, xmax: round(PI), ymin: 0, ymax: round(2 * PI), resolution: 0.03 },
    placeholder: String.raw`1 + \frac{1}{2}\sin(3\theta)\cos(2\phi)`,
  },
];

export const plotTypeInfo = (t: PlotType | undefined) =>
  PLOT_TYPES.find((p) => p.value === (t ?? "complex")) ?? (PLOT_TYPES[0] as PlotTypeInfo);

/** Mirrors `PlotRequest` in backend/src/app_backend/divisor/render.py. */
export interface PlotParams {
  /** Absent on plots saved before plot types: those are all "complex". */
  plot_type?: PlotType;
  /** Curves only: r = f(θ) drawn on x/y axes, or y = f(x) on polar axes. */
  swap_axes?: boolean;
  /** Complex polar: "ring" bends the plane's strip into a ring (Re around, Im across); "radial" is z = re^{iθ}. */
  polar_map?: "ring" | "radial";
  /** Box, grid lines, ticks and axis names; off leaves the surface (and colorbar) alone. */
  show_axes?: boolean;
  /** A library or user id, "custom" (plots `latex`), or "lab:<id>". */
  function: string;
  latex: string | null;
  mode: "2d" | "3d";
  normalize: boolean;
  /** "log" / "soft" plot the raw function on a monotone scale; "auto" follows `normalize`. */
  scale: PlotScale;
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
  /** 3D box height relative to its 5 x 5 floor. */
  height: number;
  /** "gamma" paints a 3D surface with the Γ-normalized values instead of its own height. */
  color_by: "height" | "gamma";
  /** Shade a 3D surface with a light source. */
  lighting: boolean;
  /** 3D floor in the region's own proportions instead of a square. */
  true_aspect?: boolean;
  /** Lighting: brightness multiplier, direction (matplotlib azdeg), height in degrees, gloss 0..1. */
  light_strength?: number;
  light_azim?: number;
  light_elev?: number;
  shine?: number;
  /** Respace rows and columns toward the poles, same point count. */
  adaptive?: boolean;
  /** Green's theorem at the integers: flux of ln|f| out of a disk of radius green_eps around each n. */
  green?: boolean;
  green_eps?: number;
  /** GPU only: level line and cross-sections under the mouse. */
  hover_contours?: boolean;
  /** matplotlib renders a PNG on the backend; "gpu" draws the same grid interactively in the app. */
  renderer: "matplotlib" | "gpu";
  /** GPU renderer only: saved orbit camera, position xyz then target xyz. */
  camera?: number[] | null;
}

export type PlotScale = "auto" | "log" | "soft";

/** The Plot page's one "Scale" choice, which the backend carries as `normalize` + `scale`. */
export type ScaleChoice = "raw" | "gamma" | "log" | "soft";

export const SCALE_CHOICES: { value: ScaleChoice; label: string; hint: string }[] = [
  { value: "raw", label: "Raw", hint: "The function as computed." },
  {
    value: "gamma",
    label: "Γ",
    hint: "W / Γ(W): peaks near W ≈ 1.5 and folds tall values back to 0, so poles look like hollow tubes.",
  },
  {
    value: "log",
    label: "Log",
    hint: "log10(1 + |W|), axis labelled with real values: shows how tall poles really get.",
  },
  { value: "soft", label: "Soft cap", hint: "W / (1 + |W|): poles rise all the way to a flat top at 1." },
];

export function scaleChoice(p: Pick<PlotParams, "normalize" | "scale">): ScaleChoice {
  if (p.scale === "log" || p.scale === "soft") return p.scale;
  return p.normalize ? "gamma" : "raw";
}

export function withScale(choice: ScaleChoice): Pick<PlotParams, "normalize" | "scale"> {
  if (choice === "log" || choice === "soft") return { normalize: false, scale: choice };
  return { normalize: choice === "gamma", scale: "auto" };
}

/** One-click 3D looks: each sets only the view fields it names. */
export const VIEW_PRESETS: { id: string; label: string; patch: Pick<PlotParams, "height" | "lighting"> }[] = [
  { id: "poles", label: "Poles: tall + lit", patch: { height: 3, lighting: true } },
  { id: "flat", label: "Flat", patch: { height: 1, lighting: false } },
];

export const activePreset = (p: Pick<PlotParams, "height" | "lighting">) =>
  VIEW_PRESETS.find((v) => v.patch.height === p.height && v.patch.lighting === p.lighting)?.id ?? null;

/** Short label for the view settings a plot was made with, e.g. "Γ · H3 · lit". */
export function viewSummary(
  p: Pick<PlotParams, "mode" | "normalize" | "scale" | "height" | "lighting" | "plot_type">,
): string {
  const scale = { raw: "Raw", gamma: "Γ", log: "Log", soft: "Soft cap" }[scaleChoice(p)];
  const info = plotTypeInfo(p.plot_type);
  if (info.value !== "complex") return `${info.form} · ${scale}`;
  if (p.mode !== "3d") return scale;
  return [scale, p.height !== 1 ? `H${p.height}` : "", p.lighting ? "lit" : ""].filter(Boolean).join(" · ");
}

export interface Plot {
  id: string;
  title: string;
  created: string;
  params: PlotParams;
  /** A GPU plot stored with its grid: opens as a rotatable 3D view. */
  interactive?: boolean;
  favorite?: boolean;
  /** Gallery collections this plot is filed under. */
  collections?: string[];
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
  plot_type: "complex",
  function: "2",
  latex: null,
  mode: "3d",
  normalize: true,
  scale: "auto",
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
  height: 1,
  color_by: "height",
  lighting: false,
  renderer: "matplotlib",
};

/** Same cap as the backend's MAX_POINTS, so the form can say so before sending. */
export const MAX_POINTS = 400_000;

export function gridPoints(
  p: Pick<PlotParams, "xmin" | "xmax" | "ymin" | "ymax" | "resolution" | "plot_type" | "polar_map">,
): number {
  if (p.resolution <= 0) return Number.POSITIVE_INFINITY;
  const along = Math.max(0, (p.xmax - p.xmin) / p.resolution);
  if (plotTypeInfo(p.plot_type).curve) return along;
  // Complex polar steps θ so rim samples sit one step apart, matching the backend.
  const reach = Math.max(Math.abs(p.xmax), Math.abs(p.xmin), p.resolution);
  const across = p.plot_type === "cpolar" && p.polar_map === "radial" ? (p.ymax - p.ymin) * (reach / p.resolution) : (p.ymax - p.ymin) / p.resolution;
  return along * Math.max(0, across);
}

/** Files a GPU render in the gallery: the PNG, and with `grid` (the raw `/api/grid` bytes) a live 3D plot. */
export async function saveSnapshot(params: PlotParams, png: Blob, grid?: ArrayBuffer): Promise<Plot> {
  const form = new FormData();
  form.append("params", JSON.stringify(params));
  form.append("file", png, "plot.png");
  if (grid) form.append("grid", new Blob([grid]), "grid.bin");
  return api<Plot>("/api/plots/snapshot", { method: "POST", body: form });
}

/** Re-frames a saved GPU plot: new thumbnail, and the camera it reopens at. */
export async function saveView(plotId: string, png: Blob, camera: number[]): Promise<Plot> {
  const form = new FormData();
  form.append("file", png, "plot.png");
  form.append("camera", JSON.stringify(camera));
  return api<Plot>(`/api/plots/${plotId}/view`, { method: "PUT", body: form });
}

export interface IntegerFlux {
  n: number;
  /** (1/2π) ∮ ∂ln|f|/∂r ds; null when a zero or pole sits on the circle. */
  flux: number | null;
  /** -flux/m: zeros minus poles of g for a surface |g|^-m; null for expression formulas. */
  count: number | null;
}

export const fetchFlux = (params: PlotParams) =>
  api<{ eps: number; m: number | null; rings: IntegerFlux[] }>("/api/flux", {
    method: "POST",
    body: JSON.stringify(params),
  });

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
      normalize: p.normalize && p.scale === "auto",
      xmin: p.xmin,
      xmax: p.xmax,
      ymin: p.ymin,
      ymax: p.ymax,
    }),
  });

/** `expr` also accepts whole expressions in z, not just product terms in k. */
/** The formula in the other coordinate system, as LaTeX forms to show. */
export const convertLatex = (latex: string, plot_type: PlotType) =>
  api<{ label: string; latex: string }[]>("/api/convert", {
    method: "POST",
    body: JSON.stringify({ latex, plot_type }),
  });

export const validateLatex = (latex: string, expr = false, plot_type: PlotType = "complex") =>
  api<Validation>("/api/functions/validate", {
    method: "POST",
    body: JSON.stringify({ latex, expr, plot_type }),
  });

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
  return { data, error, reload, ready, setData };
}

/** An object URL for a plot's PNG. Images need the auth header, so they can't be plain `src` URLs. */
export function usePlotImage(
  plotId: string | null,
  opts: { thumb?: boolean; enabled?: boolean } = {},
): string | null {
  const { thumb = false, enabled = true } = opts;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!plotId) {
      setUrl(null);
      return;
    }
    if (!enabled) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    apiFetch(`/api/plots/${plotId}/image${thumb ? "?thumb=1" : ""}`)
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
  }, [plotId, thumb, enabled]);
  return url;
}
