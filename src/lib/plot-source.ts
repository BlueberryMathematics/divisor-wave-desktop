import { api } from "./backend";
import type { PlotParams } from "./divisor";

/** Where the Plot page's function comes from: the built-in library, typed LaTeX, or the formula lab. */
export type PlotSource = "library" | "custom" | "lab";

export interface LabPick {
  id: number;
  name: string;
  latex: string;
  /** owner/name of the collection it came from; absent for the shared lab. */
  repo?: string;
}

/** The picker's last choice in each source, so switching tabs back restores it. */
export interface Picker {
  source: PlotSource;
  library: string;
  custom: string;
  lab: LabPick | null;
}

export const DEFAULT_CUSTOM = String.raw`\left|\prod_{k=2}^{\lfloor x\rfloor}\beta\frac{x}{k}\sin\left(\frac{\pi z}{k}\right)\right|^{-m}`;

export const labFunction = (id: number, repo?: string) => (repo ? `lab:${repo}#${id}` : `lab:${id}`);

/** The `function` / `latex` pair a render sends for the picker's current source, or null if it has none. */
export function selection(p: Picker): Pick<PlotParams, "function" | "latex"> | null {
  if (p.source === "custom") return p.custom.trim() ? { function: "custom", latex: p.custom } : null;
  if (p.source === "lab")
    return p.lab ? { function: labFunction(p.lab.id, p.lab.repo), latex: p.lab.latex } : null;
  return p.library ? { function: p.library, latex: null } : null;
}

/** Applies a picker change to the plot params. A new function drops m and β, which belong to the old one. */
export function applyPicker(params: PlotParams, picker: Picker): PlotParams {
  const sel = selection(picker);
  if (!sel) return params;
  const same = sel.function === params.function;
  return { ...params, ...sel, ...(same ? {} : { m: null, beta: null }) };
}

/** The picker state that reproduces saved params, e.g. a plot opened from the gallery. */
export function pickerFor(params: PlotParams, prev: Picker, title?: string): Picker {
  const fn = params.function;
  if (fn === "custom") return { ...prev, source: "custom", custom: params.latex ?? prev.custom };
  const lab = /^lab:(?:([^#]+)#)?(\d+)$/.exec(fn);
  if (lab) {
    const repo = lab[1] || undefined;
    const id = Number(lab[2]);
    const same = prev.lab?.id === id && prev.lab?.repo === repo;
    const name = title?.match(/^Lab #\d+: (.*)$/)?.[1] ?? (same ? (prev.lab?.name ?? "") : "");
    return {
      ...prev,
      source: "lab",
      lab: { id, name, latex: params.latex ?? "", ...(repo ? { repo } : {}) },
    };
  }
  return { ...prev, source: "library", library: fn };
}

/** A row of `GET /api/lab/formulas`. `origin` is newer than the rest; older backends leave it out. */
export interface LabFormula {
  id: number;
  name: string;
  slug: string;
  family: string;
  latex: string;
  status: string;
  score: number | null;
  origin?: string | null;
}

export const LAB_ORIGINS = ["generated", "mine", "paper", "oeis"] as const;
export type LabOrigin = (typeof LAB_ORIGINS)[number];

export function labQuery(o: { q?: string; family?: string; origin?: string; limit: number; offset: number }) {
  const p = new URLSearchParams({ db: "collection", limit: String(o.limit), offset: String(o.offset) });
  for (const k of ["q", "family", "origin"] as const) if (o[k]) p.set(k, o[k] as string);
  return `/api/lab/formulas?${p}`;
}

export const fetchLabFormulas = (o: Parameters<typeof labQuery>[0]) => api<LabFormula[]>(labQuery(o));

export const fetchLabFormula = (id: number) => api<LabFormula>(`/api/lab/formulas/${id}?db=collection`);

/** `GET /api/lab/collections`: the lab repos the picker can read, and which one it reads. */
export interface Collections {
  active: string;
  default: string;
  admin_owners: string[];
  collections: { repo: string; pulled: string | null; error: string | null; present: boolean }[];
}

const COLLECTIONS = "/api/lab/collections";
const send = (method: string, path: string, body?: unknown) =>
  api<Collections>(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });

export const collections = {
  list: () => api<Collections>(COLLECTIONS),
  add: (repo: string) => send("POST", COLLECTIONS, { repo }),
  select: (repo: string) => send("PUT", `${COLLECTIONS}/active`, { repo }),
  pull: () => send("POST", `${COLLECTIONS}/pull`),
  remove: (repo: string) => send("DELETE", `${COLLECTIONS}/${repo}`),
};

/** "#1399" or "1399" in the search box means that id. */
export function idQuery(q: string): number | null {
  const m = /^#?(\d+)$/.exec(q.trim());
  return m ? Number(m[1]) : null;
}
