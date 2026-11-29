import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Page } from "@/components/app-shell";
import { Search } from "@/components/icons";
import { JsonBlock, StatusBadge, TexText } from "@/components/lab/lab-bits";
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
import { Tab, Tabs, TabsList, TabsPanel } from "@/components/ui/tabs";
import { useBackend } from "@/lib/backend";
import {
  type Family,
  type Formula,
  type FormulaDetail,
  type Hypothesis,
  type LabDb,
  lab,
  sortHypotheses,
} from "@/lib/lab";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/lab/formulas")({ component: FormulasPage });

const PAGE = 100;
const ALL = "__all";

function FormulasPage() {
  const [db, setDb] = useState<LabDb>("shared");
  return (
    <Page
      title="Formulas"
      description="Everything the lab has proposed, with its score, status and the hypotheses tested against it."
      actions={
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
      }
    >
      <Tabs defaultValue="formulas">
        <TabsList>
          <Tab value="formulas">Formulas</Tab>
          <Tab value="hypotheses">Hypotheses</Tab>
        </TabsList>
        <TabsPanel value="formulas">
          <FormulaBrowser db={db} />
        </TabsPanel>
        <TabsPanel value="hypotheses">
          <HypothesisList db={db} />
        </TabsPanel>
      </Tabs>
    </Page>
  );
}

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function FormulaBrowser({ db }: { db: LabDb }) {
  const ready = useBackend((s) => s.status.state === "ready");
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const [family, setFamily] = useState(ALL);
  const [families, setFamilies] = useState<Family[]>([]);
  const [rows, setRows] = useState<Formula[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Formula["id"] | null>(null);

  useEffect(() => {
    if (!ready) return;
    lab.families(db).then(setFamilies, () => setFamilies([]));
  }, [ready, db]);

  const fetchPage = async (offset: number) => {
    setLoading(true);
    try {
      const page = await lab.formulas({
        q: query.trim() || undefined,
        family: family === ALL ? undefined : family,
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
  }, [ready, query, family, db]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: clear the selection when the database switches
  useEffect(() => setSelected(null), [db]);

  const familyItems = useMemo(
    () => ({ [ALL]: "All families", ...Object.fromEntries(families.map((f) => [f.family, f.family])) }),
    [families],
  );

  return (
    <div className="flex flex-col gap-4">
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
        <Select items={familyItems} value={family} onValueChange={(v) => setFamily((v as string) ?? ALL)}>
          <SelectTrigger size="sm" aria-label="Family" />
          <SelectContent>
            <SelectItem value={ALL}>All families</SelectItem>
            {families.map((f) => (
              <SelectItem key={f.family} value={f.family}>
                {f.family} <span className="text-ink-muted tabular-nums">({f.n})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {loading && <Spinner size="sm" />}
      </div>

      {error && <Callout tone="bad">{error}</Callout>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="min-w-0 overflow-hidden">
          {rows.length === 0 && !loading ? (
            <EmptyState className="m-4" title="No formulas" description="Nothing matches these filters." />
          ) : (
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-raised text-left text-xs text-ink-muted">
                  <tr className="border-b">
                    <th className="px-3 py-2 font-medium">ID</th>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Family</th>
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
                      <td className="px-3 py-2 text-ink-muted">{f.family}</td>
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
          <div className="flex flex-wrap gap-1 text-xs text-ink-muted">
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
