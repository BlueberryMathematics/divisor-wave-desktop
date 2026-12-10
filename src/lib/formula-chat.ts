import { useEffect, useState } from "react";
import { api, apiFetch } from "./backend";
import { type PlotParams, type PlotType, plotTypeInfo } from "./divisor";

/** The plot a chat was opened from. Mirrors `ChatContext` in backend/src/app_backend/lab/formula_chat.py. */
export interface ChatContext {
  plot_type: PlotType;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  latex?: string | null;
}

export type Region = Pick<PlotParams, "xmin" | "xmax" | "ymin" | "ymax">;

export interface FormulaChoice {
  latex: string;
  name: string;
  idea: string;
  ok: boolean;
  error: string | null;
  /** A chat plot id, served by `GET /api/lab/chat/plots/<id>`. */
  image: string | null;
  /** The scale the card was drawn with; "soft" for products off the complex plane. */
  scale?: "auto" | "soft";
}

/** A `widget` stream event: what a formula tool shows instead of text. */
export interface ChatWidget {
  id: string;
  kind: "choices" | "plot";
  plot_type: PlotType;
  region: Region;
  items: FormulaChoice[];
}

export interface MyFormula {
  id: string;
  name: string;
  latex: string;
  plot_type: PlotType;
  region: Partial<Region> | null;
  created: string;
}

export const myFormulas = {
  list: () => api<MyFormula[]>("/api/my-formulas"),
  add: (f: Omit<MyFormula, "id" | "created">) =>
    api<MyFormula>("/api/my-formulas", { method: "POST", body: JSON.stringify(f) }),
  remove: (id: string) => api<void>(`/api/my-formulas/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

export function contextFor(params: PlotParams, latex: string | null): ChatContext {
  const { plot_type = "complex", xmin, xmax, ymin, ymax } = params;
  return { plot_type, xmin, xmax, ymin, ymax, latex: latex?.trim() || null };
}

const fmt = (v: number) => Number(v.toFixed(3)).toString();

export function contextLabel(c: ChatContext): string {
  const info = plotTypeInfo(c.plot_type);
  const [a, b] = info.axes;
  const range = `${a} ${fmt(c.xmin)} to ${fmt(c.xmax)}`;
  return `${info.label} · ${info.curve || !b ? range : `${range}, ${b} ${fmt(c.ymin)} to ${fmt(c.ymax)}`}`;
}

/** The params patch that plots `latex` the way the chat drew it: its plot type and region. */
export function plotPatch(
  current: PlotParams,
  plotType: PlotType,
  region: Partial<Region> | null,
): Partial<PlotParams> {
  const info = plotTypeInfo(plotType);
  const same = (current.plot_type ?? "complex") === plotType;
  return { plot_type: plotType, ...(same ? {} : info.region), ...(region ?? {}) };
}

/** An object URL for a chat plot; images need the auth header, so they can't be plain `src` URLs. */
export function useChatImage(id: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return setUrl(null);
    let objectUrl: string | null = null;
    let cancelled = false;
    apiFetch(`/api/lab/chat/plots/${encodeURIComponent(id)}`)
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
  }, [id]);
  return url;
}
