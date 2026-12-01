import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Page } from "@/components/app-shell";
import { Globe, Search } from "@/components/icons";
import { DuplicateReview } from "@/components/lab/duplicate-review";
import { JsonBlock, StatusBadge, TexText } from "@/components/lab/lab-bits";
import { OeisStateBadge, OriginBadge, OriginPills, OriginRef } from "@/components/lab/origin-bits";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tab, Tabs, TabsList, TabsPanel } from "@/components/ui/tabs";
import { useBackend } from "@/lib/backend";
import { useDebounced } from "@/lib/debounce";
import {
  type Family,
  type Formula,
  type FormulaSort,
  type FormulaDetail,
  type Hypothesis,
  type LabDb,
  lab,
  ORIGINS,
  type Origin,
  type OriginCounts,
  oeisUrl,
  type Shape,
  sortHypotheses,
} from "@/lib/lab";
import { cn } from "@/lib/utils";

interface FormulasSearch {
  id?: number;
  origin?: Origin;
}

export const Route = createFileRoute("/lab/formulas")({
  component: FormulasPage,
  validateSearch: (s: Record<string, unknown>): FormulasSearch => {
    const id = Number(s.id);
    const origin = ORIGINS.find((o) => o.value === s.origin)?.value;
    return { ...(Number.isInteger(id) && id > 0 ? { id } : {}), ...(origin ? { origin } : {}) };
  },
});

const PAGE = 100;
const SORT_ITEMS: Record<FormulaSort, string> = {
  new: "Newest first",
  old: "Oldest first",
  score: "Best score",
  name: "Name",
};
const ALL = "__all";

function FormulasPage() {
  const [db, setDb] = useState<LabDb>("shared");
  return (
    <Page
      title="Formulas"
      description="Everything the lab has proposed, with its score, status and the hypotheses tested against it."
      actions={
        <div className="flex items-center gap-3">
          <Link to="/lab/oeis" className="flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
            <Globe className="size-4" /> OEIS entries
          </Link>
          <SegmentedControl
            aria-label="Database"
            size="sm"
            value={db}
            onValueChange={setDb}
            options={[
              { value: "shared", label: "Shared" },
              { value: "scratch", label: "Scratch" },
            ]}
          />
        </div>
      }
    >
      <Tabs defaultValue="formulas">
        <TabsList>
          <Tab value="formulas">Formulas</Tab>
          <Tab value="hypotheses">Hypotheses</Tab>
          <Tab value="duplicates">Find duplicates</Tab>
        </TabsList>
        <TabsPanel value="formulas">
          <FormulaBrowser db={db} />
        </TabsPanel>
        <TabsPanel value="hypotheses">
          <HypothesisList db={db} />
        </TabsPanel>
        <TabsPanel value="duplicates">
          <DuplicateReview db={db} />
        </TabsPanel>
      </Tabs>
    </Page>
  );
}

function FormulaBrowser({ db }: { db: LabDb }) {
  const ready = useBackend((s) => s.status.state === "ready");
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const [family, setFamily] = useState(ALL);
  const [families, setFamilies] = useState<Family[]>([]);
  const [shape, setShape] = useState(ALL);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [sort, setSort] = useState<FormulaSort>("new");
  const [hideDuplicates, setHideDuplicates] = useState(false);
  const [rows, setRows] = useState<Formula[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const origin: Origin = search.origin ?? "generated";
  const selected = search.id ?? null;
  const setSelected = (id: Formula["id"] | null) =>
    void navigate({ search: (s) => ({ ...s, id: id == null ? undefined : Number(id) }), replace: true });
  const setOrigin = (o: Origin) => void navigate({ search: { origin: o }, replace: true });
  const [counts, setCounts] = useState<OriginCounts | null>(null);

  useEffect(() => {
    if (!ready) return;
    lab.families(db).then(setFamilies, () => setFamilies([]));
    lab.shapes(db).then(setShapes, () => setShapes([]));
    lab.origins(db).then(setCounts, () => setCounts(null));
  }, [ready, db]);

  const fetchPage = async (offset: number) => {
    setLoading(true);
    try {
      const page = await lab.formulas({
        q: query.trim() || undefined,
        family: family === ALL ? undefined : family,
        shape: shape === ALL ? undefined : shape,
        sort,
        duplicates: hideDuplicates ? false : undefined,
        origin,
        db,
        limit: PAGE,
        offset,
      });
      setRows((prev) => (offset === 0 ? page : [...prev, ...page]));
      setMore(page.length === PAGE);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch from the top when a filter changes
  useEffect(() => {
    if (!ready) return;
    void fetchPage(0);
  }, [ready, query, family, shape, sort, hideDuplicates, origin, db]);

  const firstDb = useRef(db);
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear the selection when the database switches
  useEffect(() => {
    if (firstDb.current !== db) setSelected(null);
    firstDb.current = db;
  }, [db]);

  const familyItems = useMemo(
    () => ({ [ALL]: "All generators", ...Object.fromEntries(families.map((f) => [f.family, f.family])) }),
    [families],
  );
  const shapeItems = useMemo(
    () => ({ [ALL]: "All families", ...Object.fromEntries(shapes.map((s) => [s.family, s.family])) }),
    [shapes],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <OriginPills value={origin} onValueChange={setOrigin} counts={counts} />
        {counts && !counts.tracked && (
          <span className="text-xs text-ink-muted">
            Origins aren't in this copy of the lab yet, so everything shows as lab-generated until tester
            publishes them.
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
          <Input
            size="sm"
            className="pl-8"
            placeholder="Search name, LaTeX, notes…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search formulas"
          />
        </div>
        <Select items={shapeItems} value={shape} onValueChange={(v) => setShape((v as string) ?? ALL)}>
          <SelectTrigger size="sm" aria-label="Family" className="w-44" />
          <SelectContent>
            <SelectItem value={ALL}>All families</SelectItem>
            {shapes.map((s) => (
              <SelectItem key={s.family} value={s.family} title={s.label}>
                {s.family} <span className="text-ink-muted tabular-nums">({s.n})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select items={familyItems} value={family} onValueChange={(v) => setFamily((v as string) ?? ALL)}>
          <SelectTrigger size="sm" aria-label="Generator" className="w-44" />
          <SelectContent>
            <SelectItem value={ALL}>All generators</SelectItem>
            {families.map((f) => (
              <SelectItem key={f.family} value={f.family}>
                {f.family} <span className="text-ink-muted tabular-nums">({f.n})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select items={SORT_ITEMS} value={sort} onValueChange={(v) => v && setSort(v as FormulaSort)}>
          <SelectTrigger size="sm" aria-label="Sort" className="w-44" />
          <SelectContent>
            {Object.entries(SORT_ITEMS).map(([v, label]) => (
              <SelectItem key={v} value={v}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Switch size="sm" checked={hideDuplicates} onCheckedChange={setHideDuplicates}>
          Hide merged duplicates
        </Switch>
        {loading && <Spinner size="sm" />}
      </div>

      {error && <Callout tone="bad">{error}</Callout>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="min-w-0 overflow-hidden">
          {rows.length === 0 && !loading ? (
            <EmptyState
              className="m-4"
              title="No formulas"
              description={
                origin === "oeis" ? (
                  <>
                    No formulas came from OEIS yet. OEIS entries live in their own table:{" "}
                    <Link to="/lab/oeis" className="text-accent hover:underline">
                      open OEIS
                    </Link>
                    .
                  </>
                ) : (
                  "Nothing matches these filters."
                )
              }
            />
          ) : (
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-raised text-left text-xs text-ink-muted">
                  <tr className="border-b">
                    <th className="px-3 py-2 font-medium">ID</th>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Family</th>
                    {origin === "paper" && <th className="px-3 py-2 font-medium">Paper</th>}
                    <th className="px-3 py-2 text-right font-medium">Score</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((f) => (
                    <tr
                      key={f.id}
                      onClick={() => setSelected(f.id)}
                      className={cn(
                        "cursor-pointer border-b last:border-0 hover:bg-surface-sunken",
                        selected === f.id && "bg-surface-sunken",
                      )}
                    >
                      <td className="px-3 py-2 font-mono text-xs text-ink-muted">{f.id}</td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          className="text-left font-medium outline-none focus-visible:underline"
                          onClick={() => setSelected(f.id)}
                        >
                          {f.name || f.slug}
                        </button>
                      </td>
                      <td
                        className="px-3 py-2 text-ink-muted"
                        title={f.family ? `generator: ${f.family}` : undefined}
                      >
                        {f.shape ?? f.family}
                        {f.duplicate_of != null && (
                          <Badge className="ml-1.5" title="Merged as a repeat of this formula">
                            dup of #{f.duplicate_of}
                          </Badge>
                        )}
                      </td>
                      {origin === "paper" && (
                        <td className="max-w-40 truncate px-3 py-2 text-xs text-ink-muted">{f.origin_ref}</td>
                      )}
                      <td className="px-3 py-2 text-right tabular-nums">
                        {f.score == null ? "—" : f.score.toFixed(2)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={f.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {more && (
                <div className="p-3">
                  <Button variant="ghost" size="sm" disabled={loading} onClick={() => fetchPage(rows.length)}>
                    Load more
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
        <FormulaPane id={selected} db={db} />
      </div>
    </div>
  );
}

const tagList = (tags: Formula["tags"]): string[] =>
  Array.isArray(tags) ? tags : tags ? tags.split(/[,\s]+/).filter(Boolean) : [];

function FormulaPane({ id, db }: { id: Formula["id"] | null; db: LabDb }) {
  const [f, setF] = useState<FormulaDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setF(null);
    setError(null);
    if (id == null) return;
    let live = true;
    lab.formula(id, db).then(
      (d) => live && setF(d),
      (e) => live && setError(String(e)),
    );
    return () => {
      live = false;
    };
  }, [id, db]);

  if (id == null)
    return <EmptyState title="Pick a formula" description="Its LaTeX, notes and hypotheses show here." />;
  if (error) return <Callout tone="bad">{error}</Callout>;
  if (!f) return <Spinner />;

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex min-w-0 flex-col gap-1.5">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Badge>#{f.id}</Badge> {f.name || f.slug} <StatusBadge status={f.status} />
          </CardTitle>
          <div className="flex flex-wrap items-center gap-1 text-xs text-ink-muted">
            {f.origin && <OriginBadge origin={f.origin} />}
            {f.origin_ref && (
              <span>
                <OriginRef origin={f.origin} refText={f.origin_ref} /> ·
              </span>
            )}
            {f.family && <span>{f.family}</span>}
            {f.source && <span>· {f.source}</span>}
            {f.created && <span>· {f.created}</span>}
            {f.score != null && <span className="tabular-nums">· score {f.score.toFixed(2)}</span>}
          </div>
          {tagList(f.tags).length > 0 && (
            <div className="flex flex-wrap gap-1">
              {tagList(f.tags).map((t) => (
                <Badge key={t}>{t}</Badge>
              ))}
            </div>
          )}
        </div>
      </CardHeader>
      <CardBody className="flex flex-col gap-4">
        {f.latex && <Tex block>{f.latex}</Tex>}
        {f.notes && <TexText className="text-sm">{f.notes}</TexText>}
        {(f.sympy || f.params != null) && (
          <Collapsible>
            <CollapsibleTrigger className="text-ink-muted hover:text-ink">
              SymPy and parameters
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <div className="mt-2 flex flex-col gap-2">
                {f.sympy && <JsonBlock value={String(f.sympy)} />}
                <JsonBlock value={f.params} />
              </div>
            </CollapsiblePanel>
          </Collapsible>
        )}

        {(f.oeis ?? []).length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-medium text-ink-muted">OEIS ({f.oeis.length})</h3>
            {f.oeis.map((o) => (
              <div key={`${o.anum}-${o.relation}`} className="flex flex-wrap items-center gap-2 text-sm">
                <Link
                  to="/lab/oeis"
                  search={{ anum: o.anum }}
                  className="font-mono text-xs text-accent hover:underline"
                >
                  {o.anum}
                </Link>
                <span className="text-xs text-ink-muted">{o.relation}</span>
                {o.state !== "fetched" && <OeisStateBadge state={o.state} />}
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                <a
                  href={oeisUrl(o.anum)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-ink-muted hover:text-accent"
                >
                  oeis.org
                </a>
              </div>
            ))}
          </section>
        )}

        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-ink-muted">Hypotheses ({f.hypotheses?.length ?? 0})</h3>
          {(f.hypotheses ?? []).length === 0 && <p className="text-sm text-ink-muted">None tested yet.</p>}
          {sortHypotheses(f.hypotheses ?? []).map((h) => (
            <HypothesisItem key={h.id} h={h} />
          ))}
        </section>

        {(f.scores ?? []).length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-medium text-ink-muted">Scores</h3>
            {f.scores.map((s, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: scores have no id in the contract
              <Collapsible key={i}>
                <CollapsibleTrigger className="tabular-nums">
                  Total {Number(s.total).toFixed(2)}
                </CollapsibleTrigger>
                <CollapsiblePanel>
                  <JsonBlock className="mt-1" value={s.parts} />
                </CollapsiblePanel>
              </Collapsible>
            ))}
          </section>
        )}
      </CardBody>
    </Card>
  );
}

function HypothesisItem({ h }: { h: Hypothesis }) {
  const hasDetail = h.results != null && h.results !== "";
  return (
    <div className="flex flex-col gap-1 rounded-item border p-2.5 text-sm">
      <div className="flex items-start gap-2">
        <StatusBadge status={h.status} className="shrink-0" />
        <TexText className="min-w-0 flex-1">{h.statement}</TexText>
      </div>
      {(hasDetail || h.predictions != null) && (
        <Collapsible>
          <CollapsibleTrigger className="text-xs text-ink-muted hover:text-ink">Details</CollapsibleTrigger>
          <CollapsiblePanel>
            <div className="mt-1 flex flex-col gap-1">
              {h.predictions != null && <JsonBlock value={h.predictions} />}
              {hasDetail && <JsonBlock value={h.results} />}
            </div>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </div>
  );
}

const STATUSES = [
  { value: ALL, label: "All" },
  { value: "supported", label: "Supported" },
  { value: "open", label: "Open" },
  { value: "refuted", label: "Refuted" },
];

function HypothesisList({ db }: { db: LabDb }) {
  const ready = useBackend((s) => s.status.state === "ready");
  const [status, setStatus] = useState(ALL);
  const [list, setList] = useState<Hypothesis[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    setList(null);
    lab.hypotheses({ status: status === ALL ? undefined : status, db }).then(
      (l) => {
        setList(sortHypotheses(l));
        setError(null);
      },
      (e) => setError(String(e)),
    );
  }, [ready, status, db]);

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        aria-label="Status"
        size="sm"
        value={status}
        onValueChange={setStatus}
        options={STATUSES}
      />
      {error && <Callout tone="bad">{error}</Callout>}
      {!list && !error && <Spinner />}
      {list?.length === 0 && <EmptyState title="No hypotheses" description="Nothing with this status yet." />}
      <div className="flex flex-col gap-2">
        {list?.map((h) => (
          <HypothesisItem key={h.id} h={h} />
        ))}
      </div>
    </div>
  );
}
