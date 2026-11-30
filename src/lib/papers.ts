import { api, apiFetch } from "@/lib/backend";

/** Mirrors `/api/papers/*` in backend/src/app_backend/papers_api.py. */
export type PaperKind = "pdf" | "arxiv" | "url" | "own" | "github" | "oeis";

export interface PaperFile {
  name: string;
  kind: "pdf" | "tex";
  size?: number;
  local_only?: boolean;
}

export interface Paper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  kind: PaperKind;
  mine: boolean;
  url: string;
  arxiv_id: string;
  files: PaperFile[];
  tags: string[];
  notes: string;
  added: string;
  machine: string;
  extracted_batch: string | null;
  abstract?: string;
  anum?: string;
  own_dir?: string;
  fetch_error?: string;
  sync_error?: string;
  local_note?: string;
}

export interface ImportBatch {
  id: string;
  machine: string;
  created: string;
  origin: string;
  n: number;
  state: "queued" | "done";
  ingested?: string | null;
  added?: number;
  duplicates?: number;
}

export interface PaperDetail extends Paper {
  batches: ImportBatch[];
  editable: boolean;
}

export interface Candidate {
  index: number;
  raw: string;
  lhs: string;
  latex: string;
  parses: boolean;
  function: boolean;
  error: string;
  file: string;
}

export interface PapersConfig {
  own_repo: string;
  own_repo_found: boolean;
  machine: string;
}

export interface ExtractResult {
  batch: {
    id: string;
    machine: string;
    origin: string;
    ref: string;
    n: number;
    state: string;
    error?: string;
  };
  writer: boolean;
  skipped: number[];
}

const enc = encodeURIComponent;
const filePath = (id: string, name: string) =>
  `/api/papers/${enc(id)}/file/${name.split("/").map(enc).join("/")}`;

export const papers = {
  list: (params: { mine?: boolean; q?: string; sync?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.mine !== undefined) qs.set("mine", String(params.mine));
    if (params.q) qs.set("q", params.q);
    if (params.sync) qs.set("sync", "true");
    return api<{ papers: Paper[]; machine: string; repo_error: string | null }>(`/api/papers?${qs}`);
  },
  get: (id: string) => api<PaperDetail>(`/api/papers/${enc(id)}`),
  add: (body: { link: string; kind?: PaperKind; title?: string; mine?: boolean; tags?: string[] }) =>
    api<Paper>("/api/papers", { method: "POST", body: JSON.stringify(body) }),
  upload: (file: File, opts: { mine: boolean; title?: string; tags?: string }) => {
    const form = new FormData();
    form.set("file", file);
    form.set("mine", String(opts.mine));
    if (opts.title) form.set("title", opts.title);
    if (opts.tags) form.set("tags", opts.tags);
    return api<Paper>("/api/papers/upload", { method: "POST", body: form });
  },
  scanOwn: () =>
    api<{
      root: string;
      updated: string[];
      skipped: { id: string; why: string }[];
      sync_error: string | null;
    }>("/api/papers/scan-own", { method: "POST" }),
  config: () => api<PapersConfig>("/api/papers/config"),
  setOwnRepo: (own_repo: string) =>
    api<PapersConfig>("/api/papers/config", { method: "PUT", body: JSON.stringify({ own_repo }) }),
  update: (
    id: string,
    patch: Partial<Pick<Paper, "title" | "authors" | "year" | "tags" | "notes" | "mine">>,
  ) => api<Paper>(`/api/papers/${enc(id)}`, { method: "PATCH", body: JSON.stringify(patch) }),
  refresh: (id: string) => api<Paper>(`/api/papers/${enc(id)}/refresh`, { method: "POST" }),
  remove: (id: string) => api<void>(`/api/papers/${enc(id)}`, { method: "DELETE" }),
  formulas: (id: string, file = "") =>
    api<{ formulas: Candidate[]; parsed: number; total: number }>(
      `/api/papers/${enc(id)}/formulas${file ? `?file=${enc(file)}` : ""}`,
    ),
  extract: (id: string, indices: number[], file = "") =>
    api<ExtractResult>(`/api/papers/${enc(id)}/extract`, {
      method: "POST",
      body: JSON.stringify({ indices, file }),
    }),
  /** File bytes need the bearer token, so they come back as a blob, not a URL the webview loads itself. */
  fileBytes: async (id: string, name: string) => (await apiFetch(filePath(id, name))).arrayBuffer(),
  fileText: async (id: string, name: string) => (await apiFetch(filePath(id, name))).text(),
};

export { filePath as paperFilePath };

/** Mirrors `detect_kind` in papers.py, so the add dialog can say what a pasted link will become. */
export function guessKind(link: string): PaperKind | null {
  const s = link.trim();
  if (!s) return null;
  if (
    /^(arxiv:)?(\d{4}\.\d{4,5}(v\d+)?|[a-z][a-z-]*(\.[A-Z]{2})?\/\d{7}(v\d+)?)$/i.test(s) ||
    /arxiv\.org\/(abs|pdf|e-print|html)\//i.test(s)
  )
    return "arxiv";
  if (/github\.com\/[\w.-]+\/[\w.-]+/i.test(s)) return "github";
  if (/oeis\.org/i.test(s) || /^A\d{6}$/i.test(s)) return "oeis";
  return "url";
}

const MINE_OWNERS = ["blueberrymathematics", "leoborcherding"];

/** Mirrors the backend default: Leo's GitHub orgs and OEIS links are his work, the rest follows the shelf. */
export function guessMine(link: string, fallback: boolean): boolean {
  const kind = guessKind(link);
  if (kind === "oeis") return true;
  if (kind === "github") {
    const owner = /github\.com\/([\w.-]+)\//i.exec(link)?.[1]?.toLowerCase() ?? "";
    return MINE_OWNERS.includes(owner);
  }
  return fallback;
}

export const KIND_LABEL: Record<PaperKind, string> = {
  pdf: "PDF",
  arxiv: "arXiv",
  url: "Link",
  own: "My paper",
  github: "GitHub",
  oeis: "OEIS",
};

/** What the viewer shows: a PDF and a TeX source, each the first of its kind unless one is picked. */
export function pickFiles(files: PaperFile[], chosen?: { pdf?: string; tex?: string }) {
  const of = (kind: PaperFile["kind"], name?: string) =>
    files.find((f) => f.kind === kind && f.name === name) ?? files.find((f) => f.kind === kind);
  return { pdf: of("pdf", chosen?.pdf), tex: of("tex", chosen?.tex) };
}

export function byline(p: Pick<Paper, "authors" | "year">): string {
  const a = p.authors ?? [];
  const who = a.length > 3 ? `${a[0]} et al.` : a.join(", ");
  return [who, p.year].filter(Boolean).join(" · ");
}

/** Where an extracted batch stands, in words. */
export function batchLabel(b: Pick<ImportBatch, "state" | "added" | "duplicates" | "n">, writer?: boolean) {
  if (b.state === "done") {
    const dup = b.duplicates ? `, ${b.duplicates} already there` : "";
    return `In the lab: ${b.added ?? 0} of ${b.n} added${dup}`;
  }
  return writer ? "Queued, ingesting here" : "Queued, waiting for tester";
}

/** Formulas worth ticking by default: ones the lab can parse that are functions of z, x or s. */
export function defaultPicks(cands: Candidate[]): Set<number> {
  return new Set(cands.filter((c) => c.parses && c.function).map((c) => c.index));
}
