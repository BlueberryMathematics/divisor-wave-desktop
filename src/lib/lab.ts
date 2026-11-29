import { api, apiFetch } from "@/lib/backend";
import { readSse } from "@/lib/sse";

/** Mirrors the `/api/lab/*` routes in backend/src/app_backend/lab. */
export type LabDb = "shared" | "scratch";

export interface UnslothEngine {
  url: string;
  model: string;
  has_key: boolean;
  reachable: boolean;
  ready: boolean;
  loaded?: string[];
  error?: string;
}

export interface ClaudeEngine {
  found: boolean;
  ready: boolean;
  model: string;
  path: string;
}

export interface LabConfig {
  unsloth_url: string;
  unsloth_model: string;
  claude_model: string;
}

export interface LabMachine {
  name: string;
  state: "idle" | "running" | "offline";
  run_id: string | null;
  round: number;
  rounds: number;
  updated: string;
}

export interface LabStatus {
  machine: string;
  writer: boolean;
  repo: { present: boolean; last_pull: string | null; error: string | null };
  counts: {
    formulas: number;
    hypotheses: number;
    supported: number;
    scores: number;
    sequences: number;
    oeis_links: number;
  };
  engines: { unsloth: UnslothEngine; claude: ClaudeEngine };
  machines: LabMachine[];
  config: LabConfig;
}

export interface Formula {
  id: number | string;
  slug: string;
  name: string;
  family: string;
  latex: string;
  status: string;
  tags: string | string[] | null;
  source: string;
  notes: string;
  created: string;
  score: number | null;
}

export interface Hypothesis {
  id: number | string;
  statement: string;
  predictions?: unknown;
  status: string;
  results: unknown;
}

export interface FormulaScore {
  total: number;
  parts: unknown;
  [key: string]: unknown;
}

export interface FormulaDetail extends Formula {
  sympy?: string | null;
  params?: unknown;
  hypotheses: Hypothesis[];
  scores: FormulaScore[];
  [key: string]: unknown;
}

export interface Family {
  family: string;
  n: number;
}

export type RunWhere = "tester" | "local";
export type RunEngine = "unsloth" | "claude";
export type RunMode = "loop" | "orchestrate";
export type RunState = "requested" | "running" | "done" | "failed" | "cancelled";

export interface Run {
  id: string;
  where: RunWhere;
  engine: RunEngine;
  mode: RunMode;
  state: RunState;
  rounds: number;
  round: number;
  proposed: number;
  added: number;
  supported: number;
  workers: number;
  theme: string;
  created: string;
  updated: string;
  log: string[];
}

export interface RoundOutcome {
  id?: number | string;
  name: string;
  latex: string;
  idea: string;
  predict: string;
  outcome: string;
  verdict?: string;
  score?: number;
}

export interface RunRound {
  round: number;
  themes: string[];
  focus: string;
  seconds: number;
  at: string;
  outcomes: RoundOutcome[];
  review: { observations: string[]; next_focus: string; paper_worthy: number[] };
}

/** `GET /lab/runs/{id}` returns the Run with `rounds` replaced by the round list. */
export type RunWithRounds = Omit<Run, "rounds"> & { rounds: RunRound[] | number };

export interface StartRun {
  where: RunWhere;
  engine: RunEngine;
  mode: RunMode;
  rounds: number;
  per_round: number;
  workers: number;
  max_minutes: number;
  theme: string;
}

export const ACTIVE_STATES: RunState[] = ["requested", "running"];
export const isActive = (r: { state: RunState }) => ACTIVE_STATES.includes(r.state);

const qs = (params: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const lab = {
  status: () => api<LabStatus>("/api/lab/status"),
  sync: () => api<LabStatus>("/api/lab/sync", { method: "POST" }),
  setConfig: (patch: Partial<LabConfig>) =>
    api<LabConfig>("/api/lab/config", { method: "PUT", body: JSON.stringify(patch) }),
  formulas: (o: { q?: string; family?: string; db?: LabDb; limit?: number; offset?: number } = {}) =>
    api<Formula[]>(`/api/lab/formulas${qs({ limit: 100, offset: 0, ...o })}`),
  formula: (id: Formula["id"], db?: LabDb) =>
    api<FormulaDetail>(`/api/lab/formulas/${encodeURIComponent(String(id))}${qs({ db })}`),
  families: (db?: LabDb) => api<Family[]>(`/api/lab/families${qs({ db })}`),
  hypotheses: (o: { status?: string; db?: LabDb } = {}) => api<Hypothesis[]>(`/api/lab/hypotheses${qs(o)}`),
  runs: () => api<Run[]>("/api/lab/runs"),
  run: (id: string) => api<RunWithRounds>(`/api/lab/runs/${id}`),
  startRun: (body: StartRun) => api<Run>("/api/lab/runs", { method: "POST", body: JSON.stringify(body) }),
  cancelRun: (id: string) => api<void>(`/api/lab/runs/${id}`, { method: "DELETE" }),
};

/** Follows a local run's SSE stream; calls `onRun` for each update until `end` or abort. */
export async function followRun(id: string, onRun: (run: Run) => void, signal?: AbortSignal) {
  const res = await apiFetch(`/api/lab/runs/${id}/events`, { signal });
  for await (const ev of readSse(res, signal)) {
    onRun(JSON.parse(ev.data) as Run);
    if (ev.event === "end") break;
  }
}

/** "3 min ago" from an ISO timestamp (or a unix seconds number). */
export function ago(when: string | number | null | undefined, now = Date.now()): string {
  if (when === null || when === undefined || when === "") return "never";
  const t = typeof when === "number" ? when * 1000 : Date.parse(when);
  if (Number.isNaN(t)) return String(when);
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export type Tone = "neutral" | "good" | "warn" | "bad";

const STATUS_TONE: Record<string, Tone> = {
  supported: "good",
  confirmed: "good",
  proven: "good",
  done: "good",
  pass: "good",
  passed: "good",
  refuted: "bad",
  failed: "bad",
  fail: "bad",
  rejected: "bad",
  running: "warn",
  requested: "warn",
  open: "neutral",
  partial: "warn",
  inconclusive: "warn",
};

/** Badge tone for a hypothesis status, run state or verdict. Unknown words stay neutral. */
export const toneOf = (status: string | null | undefined): Tone =>
  STATUS_TONE[(status ?? "").toLowerCase()] ?? "neutral";

/** Supported first, then open-ish, then refuted. */
export function sortHypotheses<T extends { status: string }>(list: T[]): T[] {
  const rank = (s: string) => {
    const t = toneOf(s);
    return t === "good" ? 0 : t === "warn" ? 1 : t === "neutral" ? 2 : 3;
  };
  return [...list].sort((a, b) => rank(a.status) - rank(b.status));
}

export type TexPart = { kind: "text"; text: string } | { kind: "math"; text: string; block: boolean };

/** Splits prose into text and `$...$` / `$$...$$` math. A lone `$` (a price) stays text. */
export function splitTex(src: string): TexPart[] {
  const parts: TexPart[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (m.index > last) parts.push({ kind: "text", text: src.slice(last, m.index) });
    if (m[1] !== undefined) parts.push({ kind: "math", text: m[1].trim(), block: true });
    else parts.push({ kind: "math", text: (m[2] ?? "").trim(), block: false });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push({ kind: "text", text: src.slice(last) });
  return parts;
}
