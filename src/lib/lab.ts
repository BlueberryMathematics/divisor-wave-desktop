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
  /** An OEIS entry mentioning one of these (author, name or comments) is marked as Leo's. */
  oeis_authors: string[];
}

export interface LabMachine {
  name: string;
  state: "idle" | "running" | "offline";
  run_id: string | null;
  round: number;
  lead?: boolean;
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

/** Where a formula came from; kept apart from what formula_db records about it. */
export type Origin = "generated" | "mine" | "paper" | "oeis";

export const ORIGINS: { value: Origin; label: string }[] = [
  { value: "generated", label: "Lab-generated" },
  { value: "mine", label: "Mine" },
  { value: "paper", label: "From papers" },
  { value: "oeis", label: "OEIS" },
];

export interface OriginCounts {
  counts: Record<Origin, number>;
  /** False until the writer has published origins; every formula then reads as generated. */
  tracked: boolean;
  oeis_entries: number;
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
  origin: Origin;
  origin_ref: string;
  /** Structural family from the formula's shape (canon.py), not the generator in `family`. */
  shape?: string | null;
  /** Set once a merge marked this formula as a repeat of another. */
  duplicate_of?: number | null;
}

export interface Shape {
  family: string;
  label: string;
  n: number;
}

export type FormulaSort = "new" | "old" | "score" | "name";

/** How a duplicate relates to its group's formula. */
export type DuplicateHow = "form" | "values" | "same" | "scaled" | "power" | "linked";

export interface DuplicateFormula {
  id: number;
  name: string;
  family: string;
  latex: string;
  status: string;
  origin: Origin;
  score: number | null;
  hypotheses: number;
  shape: string;
}

export interface DuplicateMember extends DuplicateFormula {
  how: DuplicateHow;
  factor: number | null;
  exponent: number | null;
  state: "pending" | "queued" | "merged";
}

export interface DuplicateGroup {
  canonical: DuplicateFormula;
  members: DuplicateMember[];
  pending: number;
}

export interface Duplicates {
  groups: DuplicateGroup[];
  formulas: number;
  pending: number;
  merged: number;
  kept_separate: number;
  writer: boolean;
}

export interface DuplicateDecision {
  formula_id: number;
  duplicate_of: number;
  decision: "merge" | "separate";
  how?: string;
  factor?: number | null;
  exponent?: number | null;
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
  oeis: { anum: string; relation: string; name: string; state: OeisState }[];
  [key: string]: unknown;
}

/** fetched: in oeis_entries. linked: only referenced from a formula. queued: waiting for the writer. */
export type OeisState = "fetched" | "linked" | "queued";

export interface OeisRow {
  anum: string;
  name: string;
  mine: boolean;
  state: OeisState;
  fetched: string | null;
  keywords: string;
  author: string;
  linked: number;
  /** Batch id when a (re)import is waiting for the writer. */
  queued: string | null;
}

export interface OeisLinkedFormula {
  id: number;
  slug: string;
  name: string;
  family: string;
  latex: string;
  status: string;
  origin: Origin;
  origin_ref: string;
  relations: string[];
}

export interface OeisEntry extends Omit<OeisRow, "linked"> {
  data: string;
  formula: string;
  terms: string[];
  formulas: OeisLinkedFormula[];
}

export interface OeisSearchHit {
  anum: string;
  name: string;
  data: string;
  formula: string;
  keywords: string;
  author: string;
  mine: boolean;
  first_terms: number[];
  /** What the lab already has for it. */
  have: OeisState | null;
}

export interface OeisImportResult {
  batch: { id: string; machine: string; created: string; n: number; error?: string | null };
  writer: boolean;
  items: { anum: string; name: string; mine: boolean }[];
  failed: { anum: string; error: string }[];
}

export interface ImportBatch {
  id: string;
  machine: string;
  created: string;
  kind: "oeis" | "formulas";
  origin: string;
  ref: string;
  n: number;
}

export interface DoneBatch extends Partial<ImportBatch> {
  id: string;
  ingested: string | null;
  by: string | null;
  results: Record<string, unknown>[];
}

export interface ImportsState {
  writer: boolean;
  oeis_authors: string[];
  pending: ImportBatch[];
  done: DoneBatch[];
}

export interface Family {
  family: string;
  n: number;
}

export type RunWhere = "tester" | "local";
export type RunEngine = "unsloth" | "claude";
export type RunMode = "loop" | "orchestrate" | "identities";
export type RunState = "requested" | "running" | "done" | "failed" | "cancelled";

export interface Run {
  id: string;
  where: RunWhere;
  engine: RunEngine;
  mode: RunMode;
  state: RunState;
  rounds: number;
  round: number;
  lead?: boolean;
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
  lead?: boolean;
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
  formulas: ({
    origin,
    ...o
  }: {
    q?: string;
    family?: string;
    shape?: string;
    sort?: FormulaSort;
    duplicates?: boolean;
    origin?: Origin | Origin[];
    db?: LabDb;
    limit?: number;
    offset?: number;
  } = {}) =>
    api<Formula[]>(
      `/api/lab/formulas${qs({
        limit: 100,
        offset: 0,
        ...o,
        duplicates: o.duplicates === undefined ? undefined : String(o.duplicates),
        origin: [origin ?? []].flat().join(","),
      })}`,
    ),
  origins: (db?: LabDb) => api<OriginCounts>(`/api/lab/origins${qs({ db })}`),
  oeisList: (o: { q?: string; mine?: boolean; limit?: number; offset?: number } = {}) =>
    api<OeisRow[]>(
      `/api/lab/oeis${qs({ limit: 100, offset: 0, ...o, mine: o.mine === undefined ? undefined : String(o.mine) })}`,
    ),
  oeisEntry: (anum: string) => api<OeisEntry>(`/api/lab/oeis/${encodeURIComponent(anum)}`),
  oeisSearch: (q: string, start = 0) =>
    api<{ q: string; start: number; results: OeisSearchHit[] }>("/api/lab/oeis/search", {
      method: "POST",
      body: JSON.stringify({ q, start }),
    }),
  oeisImport: (anums: string[], mine?: boolean) =>
    api<OeisImportResult>("/api/lab/oeis/import", { method: "POST", body: JSON.stringify({ anums, mine }) }),
  imports: () => api<ImportsState>("/api/lab/imports"),
  formula: (id: Formula["id"], db?: LabDb) =>
    api<FormulaDetail>(`/api/lab/formulas/${encodeURIComponent(String(id))}${qs({ db })}`),
  families: (db?: LabDb) => api<Family[]>(`/api/lab/families${qs({ db })}`),
  shapes: (db?: LabDb) => api<Shape[]>(`/api/lab/shapes${qs({ db })}`),
  duplicates: (db?: LabDb) => api<Duplicates>(`/api/lab/duplicates${qs({ db })}`),
  decideDuplicates: (decisions: DuplicateDecision[]) =>
    api<{ batch: { id: string; n: number; error?: string }; writer: boolean }>("/api/lab/duplicates", {
      method: "POST",
      body: JSON.stringify({ decisions }),
    }),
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
  kept: "good",
  duplicate: "neutral",
  trivial: "neutral",
  error: "bad",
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

export const oeisUrl = (anum: string) => `https://oeis.org/${anum.toUpperCase()}`;

/** Where a formula's origin ref points: an OEIS page, a URL, or (for papers) the paper in the library. */
export function originRef(
  origin: Origin,
  ref: string | null | undefined,
): { text: string; href?: string; paperId?: string } | null {
  const r = (ref ?? "").trim();
  if (!r) return null;
  if (/^A\d{6}$/i.test(r)) return { text: r.toUpperCase(), href: oeisUrl(r) };
  if (/^https?:\/\//.test(r)) return { text: r, href: r };
  if (origin === "paper" || origin === "mine") return { text: r, paperId: r };
  return { text: r };
}

/** Accepts "A000040", "40", "a40, A287324-A287325" and the like; returns unique A-numbers or null on junk. */
export function parseAnums(text: string): string[] | null {
  const out: string[] = [];
  for (const raw of text.split(/[\s,;]+/).filter(Boolean)) {
    const range = raw.match(/^[Aa]?(\d{1,7})-[Aa]?(\d{1,7})$/);
    if (range) {
      const [lo, hi] = [Number(range[1]), Number(range[2])];
      if (hi < lo || hi - lo > 50) return null;
      for (let n = lo; n <= hi; n++) out.push(`A${String(n).padStart(6, "0")}`);
      continue;
    }
    const one = raw.match(/^[Aa]?(\d{1,7})$/);
    if (!one) return null;
    out.push(`A${String(Number(one[1])).padStart(6, "0")}`);
  }
  return [...new Set(out)];
}
