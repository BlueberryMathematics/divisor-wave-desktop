import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Page } from "@/components/app-shell";
import { FileSearch, RotateCw, Search } from "@/components/icons";
import { StatusBadge } from "@/components/lab/lab-bits";
import { OeisImportDialog } from "@/components/lab/oeis-import-dialog";
import { MineBadge, OeisStateBadge, OriginBadge } from "@/components/lab/origin-bits";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { useBackend } from "@/lib/backend";
import { useDebounced } from "@/lib/debounce";
import { ago, type ImportsState, lab, type OeisEntry, type OeisRow, oeisUrl } from "@/lib/lab";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/lab/oeis")({
  component: OeisPage,
  validateSearch: (s: Record<string, unknown>): { anum?: string } =>
    typeof s.anum === "string" && s.anum ? { anum: s.anum } : {},
});

const PAGE = 100;

function queuedText(batches: ImportsState["pending"]) {
  const n = batches.reduce((sum, b) => sum + b.n, 0);
  const one = n === 1;
  return `${n} OEIS ${one ? "entry is" : "entries are"} queued, waiting for tester to add ${one ? "it" : "them"} to the shared lab (oldest ${ago(batches[0]?.created)}).`;
}
type MineFilter = "all" | "mine" | "others";

function OeisPage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const { anum } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const [mine, setMine] = useState<MineFilter>("all");
  const [rows, setRows] = useState<OeisRow[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imports, setImports] = useState<ImportsState | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [version, setVersion] = useState(0);

  const fetchPage = useCallback(
    async (offset: number) => {
      setLoading(true);
      try {
        const page = await lab.oeisList({
          q: query.trim() || undefined,
          mine: mine === "all" ? undefined : mine === "mine",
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
    },
    [query, mine],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: version bumps after an import or a sync
  useEffect(() => {
    if (!ready) return;
    void fetchPage(0);
    lab.imports().then(setImports, () => setImports(null));
  }, [ready, fetchPage, version]);

  const sync = async () => {
    setSyncing(true);
    try {
      await lab.sync();
      setVersion((v) => v + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setSyncing(false);
    }
  };

  const queued = (imports?.pending ?? []).filter((b) => b.kind === "oeis");
  const select = (a: string | undefined) => void navigate({ search: a ? { anum: a } : {}, replace: true });

  return (
    <Page
      title="OEIS"
      description="Sequences from the OEIS, kept apart from the lab's own formulas, with the lab formulas that match each one."
      actions={
        <div className="flex items-center gap-2">
          <Link to="/lab/formulas" className="flex items-center gap-1.5 px-2 text-sm text-ink-muted hover:text-ink">
            <FileSearch className="size-4" /> Formulas
          </Link>
          <OeisImportDialog
            authors={imports?.oeis_authors ?? []}
            writer={imports?.writer ?? false}
            onImported={() => setVersion((v) => v + 1)}
          />
        </div>
      }
    >
      {queued.length > 0 && (
        <Callout tone="warn">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex-1">{queuedText(queued)}</span>
            <Button size="sm" variant="secondary" disabled={syncing} onClick={sync}>
              {syncing ? <Spinner size="sm" /> : <RotateCw />} Check now
            </Button>
          </div>
        </Callout>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
          <Input
            size="sm"
            className="pl-8"
            placeholder="Search A-number, name, keywords, terms…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search OEIS entries"
          />
        </div>
        <SegmentedControl
          aria-label="Whose"
          size="sm"
          value={mine}
          onValueChange={setMine}
          options={[
            { value: "all", label: "All" },
            { value: "mine", label: "Mine" },
            { value: "others", label: "Others" },
          ]}
        />
        {loading && <Spinner size="sm" />}
      </div>

      {error && <Callout tone="bad">{error}</Callout>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="min-w-0 overflow-hidden">
          {rows.length === 0 && !loading ? (
            <EmptyState
              className="m-4"
              title="No OEIS entries"
              description={q || mine !== "all" ? "Nothing matches these filters." : "Add some from OEIS."}
            />
          ) : (
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-raised text-left text-xs text-ink-muted">
                  <tr className="border-b">
                    <th className="px-3 py-2 font-medium">A-number</th>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 text-right font-medium">Formulas</th>
                    <th className="px-3 py-2 font-medium">Fetched</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr
                      key={r.anum}
                      onClick={() => select(r.anum)}
                      className={cn(
                        "cursor-pointer border-b last:border-0 hover:bg-surface-sunken",
                        anum === r.anum && "bg-surface-sunken",
                      )}
                    >
                      <td className="px-3 py-2 font-mono text-xs">
                        <button
                          type="button"
                          className="outline-none focus-visible:underline"
                          onClick={() => select(r.anum)}
                        >
                          {r.anum}
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {r.mine && <MineBadge />}
                          <span className={cn("line-clamp-2", !r.name && "text-ink-muted")}>
                            {r.name || "Not fetched yet"}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.linked || "—"}</td>
                      <td className="px-3 py-2 text-xs text-ink-muted">
                        {r.state === "fetched" && r.fetched ? (
                          ago(r.fetched)
                        ) : (
                          <OeisStateBadge short state={r.queued ? "queued" : r.state} />
                        )}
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
        <OeisPane anum={anum ?? null} version={version} />
      </div>
    </Page>
  );
}

function OeisPane({ anum, version }: { anum: string | null; version: number }) {
  const [e, setE] = useState<OeisEntry | null>(null);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch after an import or a sync
  useEffect(() => {
    setE(null);
    setError(null);
    if (!anum) return;
    let live = true;
    lab.oeisEntry(anum).then(
      (d) => live && setE(d),
      (err) => live && setError(String(err)),
    );
    return () => {
      live = false;
    };
  }, [anum, version]);

  if (!anum)
    return (
      <EmptyState title="Pick an entry" description="Its terms, OEIS formulas and the lab formulas linked to it." />
    );
  if (error) return <Callout tone="bad">{error}</Callout>;
  if (!e) return <Spinner />;

  const keywords = (e.keywords || "").split(",").filter(Boolean);
  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex min-w-0 flex-col gap-1.5">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <a
              href={oeisUrl(e.anum)}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-accent hover:underline"
            >
              {e.anum}
            </a>
            {e.mine && <MineBadge />}
            {(e.state !== "fetched" || e.queued) && <OeisStateBadge state={e.queued ? "queued" : e.state} />}
          </CardTitle>
          {e.name && <p className="text-sm">{e.name}</p>}
          <div className="flex flex-wrap gap-1 text-xs text-ink-muted">
            {e.author && <span>{e.author.replace(/_/g, "")}</span>}
            {e.fetched && <span>· fetched {ago(e.fetched)}</span>}
          </div>
          {keywords.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {keywords.map((k) => (
                <Badge key={k}>{k}</Badge>
              ))}
            </div>
          )}
        </div>
      </CardHeader>
      <CardBody className="flex flex-col gap-4">
        {e.state === "linked" && !e.queued && (
          <p className="text-sm text-ink-muted">
            A lab formula points at this entry, but its OEIS record hasn't been fetched. Add it from OEIS to
            see its terms and formulas here.
          </p>
        )}
        {e.terms.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-ink-muted">Terms ({e.terms.length})</h3>
            <p className="rounded-item bg-surface-sunken p-2.5 font-mono text-xs leading-relaxed break-all">
              {e.terms.join(", ")}
            </p>
          </section>
        )}
        {e.formula && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-ink-muted">OEIS formulas</h3>
            <pre className="max-h-64 overflow-auto rounded-item bg-surface-sunken p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap">
              {e.formula}
            </pre>
          </section>
        )}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-ink-muted">Lab formulas ({e.formulas.length})</h3>
          {e.formulas.length === 0 && <p className="text-sm text-ink-muted">None linked yet.</p>}
          {e.formulas.map((f) => (
            <Link
              key={f.id}
              to="/lab/formulas"
              search={{ id: f.id, origin: f.origin }}
              className="flex flex-col gap-1.5 rounded-item border p-2.5 text-sm hover:border-accent"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge>#{f.id}</Badge>
                <span className="font-medium">{f.name || f.slug}</span>
                <StatusBadge status={f.status} />
                <OriginBadge origin={f.origin} />
                <span className="text-xs text-ink-muted">{f.relations.join(", ")}</span>
              </div>
              {f.latex && (
                <div className="overflow-x-auto">
                  <Tex>{f.latex}</Tex>
                </div>
              )}
            </Link>
          ))}
        </section>
      </CardBody>
    </Card>
  );
}
