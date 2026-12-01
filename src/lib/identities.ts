import { api } from "@/lib/backend";

/** Mirrors `/api/identities` in backend/src/app_backend/identities_api.py. */
export type IdentityStatus = "verified" | "failed" | "unverified" | "definition";
export type IdentityOrigin = "paper" | "classical" | "generated" | "derived" | "oeis" | "mine";

export const STATUSES: IdentityStatus[] = ["verified", "failed", "unverified", "definition"];
export const IDENTITY_ORIGINS: IdentityOrigin[] = [
  "paper",
  "classical",
  "generated",
  "derived",
  "oeis",
  "mine",
];

export interface Identity {
  id: string;
  name: string;
  lhs: string;
  rhs: string;
  origin: IdentityOrigin;
  ref: string;
  section: string;
  page: number | null;
  page_approx?: boolean;
  tex_line: number | null;
  conditions: string;
  kind: "identity" | "definition";
  tags: string[];
  notes: string;
  status: IdentityStatus;
  max_error: number | null;
  verified: string | null;
  shared: boolean;
  queued?: boolean;
  derivation?: Derivation | null;
  provenance?: Record<string, unknown> | null;
  duplicate_of?: string | null;
  family?: string;
}

export interface IdentityList {
  items: Identity[];
  families: Family[];
  tags: string[];
  counts: Record<IdentityStatus, number>;
  total: number;
}

export interface LinkedFormula {
  id: number;
  name: string;
  latex: string;
}

export interface IdentityDetail extends Identity {
  check: Record<string, unknown> | null;
  formulas: LinkedFormula[];
}

export interface CheckPoint {
  at: Record<string, string>;
  lhs: string;
  rhs: string;
  error: number;
}

export interface CheckLine {
  var: string;
  x: number[];
  error: (number | null)[];
  lhs: (number | null)[];
  rhs: (number | null)[];
}

export interface VerifyResult {
  status: IdentityStatus;
  max_error: number | null;
  tol?: number;
  points: CheckPoint[];
  error?: string;
  line: CheckLine | null;
  symbolic: { equal: boolean | null; residual: string } | null;
}

export interface IdentityFilter {
  family?: string;
  sort?: string;
  hideDuplicates?: boolean;
  q?: string;
  tag?: string;
  origin?: string;
  status?: string;
  kind?: string;
}

function qs(f: IdentityFilter): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.tag) p.set("tag", f.tag);
  if (f.origin) p.set("origin", f.origin);
  if (f.status) p.set("status_", f.status);
  if (f.kind) p.set("kind", f.kind);
  if (f.family) p.set("family", f.family);
  if (f.sort) p.set("sort", f.sort);
  if (f.hideDuplicates) p.set("duplicates", "false");
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const identities = {
  list: (f: IdentityFilter = {}) => api<IdentityList>(`/api/identities${qs(f)}`),
  get: (id: string) => api<IdentityDetail>(`/api/identities/${encodeURIComponent(id)}`),
  verify: (id: string) =>
    api<VerifyResult>(`/api/identities/${encodeURIComponent(id)}/verify`, { method: "POST" }),
};

export function statusTone(s: IdentityStatus): "good" | "bad" | "warn" | "neutral" {
  return s === "verified" ? "good" : s === "failed" ? "bad" : s === "unverified" ? "warn" : "neutral";
}

export function fmtError(e: number | null | undefined): string {
  if (e == null) return "n/a";
  if (e === 0) return "0";
  return e < 1e-3 || e >= 1e4 ? e.toExponential(1) : e.toPrecision(3);
}

/** Plot-ready text: drops `\left`/`\right` sizing and a leading `name(z) =` so Custom plotting gets an expression. */
export function plottable(tex: string): string {
  return tex.replace(/\\left|\\right/g, "").trim();
}

export interface Derivation {
  op: string;
  args: Record<string, string>;
  parents: (string | Derivation)[];
}

export interface Operation {
  name: string;
  label: string;
  arity: 1 | 2;
  help: string;
}

export interface Candidate
  extends Omit<Identity, "status" | "page" | "tex_line" | "section" | "ref" | "shared"> {
  check: Record<string, unknown>;
  derivation: Derivation;
  status: "verified";
  depth: number;
}

export interface DeriveStats {
  tried: number;
  kept: number;
  failed: number;
  error: number;
  trivial: number;
  duplicate: number;
  too_big: number;
  seconds: number;
}

export interface DeriveResult {
  candidates: Candidate[];
  stats: DeriveStats;
  out_of_time: boolean;
}

export interface DeriveRequest {
  seeds: string[];
  ops: string[];
  depth?: number;
  limit?: number;
  budget?: number;
}

export const derivations = {
  ops: () => api<Operation[]>("/api/identities/ops"),
  run: (req: DeriveRequest) =>
    api<DeriveResult>("/api/identities/derive", { method: "POST", body: JSON.stringify(req) }),
  keep: (items: Candidate[]) =>
    api<{ kept: string[]; rejected: { id: string; reason: string }[]; shared: boolean }>(
      "/api/identities/keep",
      {
        method: "POST",
        body: JSON.stringify({ items }),
      },
    ),
};

/** One line per derivation: `subst(z→2z) · weierstrass-sin`, nested parents in brackets. */
export function describeDerivation(d: Derivation | string): string {
  if (typeof d === "string") return d;
  const args = Object.entries(d.args)
    .map(([k, v]) => (k === "to" ? `→${v}` : k === "at" ? `=${v}` : ""))
    .join("");
  const parents = d.parents.map((p) => (typeof p === "string" ? p : `[${describeDerivation(p)}]`)).join(", ");
  return `${d.op}${args} · ${parents}`;
}

/** Every seed id a derivation tree bottoms out at. */
export function derivationRoots(d: Derivation | string): string[] {
  if (typeof d === "string") return [d];
  return [...new Set(d.parents.flatMap(derivationRoots))];
}

export interface Family {
  family: string;
  label: string;
  n: number;
}

export interface DupBrief {
  id: string;
  name: string;
  lhs: string;
  rhs: string;
  origin: IdentityOrigin;
  status: IdentityStatus;
  family: string;
}

export interface DupMember extends DupBrief {
  how: "form" | "values" | "scaled" | "substitution" | "linked";
  detail: string;
  state: "pending" | "merged" | "queued";
}

export interface DupGroup {
  canonical: DupBrief;
  members: DupMember[];
  pending: number;
}

export interface Duplicates {
  groups: DupGroup[];
  identities: number;
  pending: number;
  merged: number;
  kept_separate: number;
  writer: boolean;
}

export interface TreeNode extends Omit<DupBrief, "family"> {
  family: string;
  derivation: Derivation | null;
  children: TreeNode[];
}

export const dedupe = {
  groups: () => api<Duplicates>("/api/identities/duplicates"),
  decide: (items: { id: string; duplicate_of: string; decision: "merge" | "separate"; how?: string }[]) =>
    api<{ shared: boolean }>("/api/identities/duplicates", {
      method: "POST",
      body: JSON.stringify({ items }),
    }),
  tree: () =>
    api<{ families: { family: string; label: string; roots: TreeNode[] }[] }>("/api/identities/tree"),
};
