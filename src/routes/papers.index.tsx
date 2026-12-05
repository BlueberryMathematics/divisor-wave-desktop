import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Page } from "@/components/app-shell";
import { FileText, Plus, RotateCw, Search } from "@/components/icons";
import { AddPaperDialog } from "@/components/papers/add-paper-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tab, Tabs, TabsList } from "@/components/ui/tabs";
import { useBackend } from "@/lib/backend";
import { byline, KIND_LABEL, type Paper, papers } from "@/lib/papers";

type Shelf = "mine" | "library";

export const Route = createFileRoute("/papers/")({
  component: PapersPage,
  validateSearch: (s: Record<string, unknown>): { shelf?: Shelf } =>
    s.shelf === "library" ? { shelf: "library" } : {},
});

function PapersPage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const shelf = Route.useSearch().shelf ?? "mine";
  const navigate = Route.useNavigate();
  const [q, setQ] = useState("");
  const [list, setList] = useState<Paper[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(
    (sync = false) => {
      papers.list({ q, sync }).then(
        (r) => {
          setList(r.papers);
          setError(r.repo_error);
        },
        (e) => setError(String(e)),
      );
    },
    [q],
  );

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => load(), q ? 200 : 0);
    return () => clearTimeout(t);
  }, [ready, load, q]);

  const shown = list?.filter((p) => p.mine === (shelf === "mine")) ?? [];
  const counts = {
    mine: list?.filter((p) => p.mine).length ?? 0,
    library: list?.filter((p) => !p.mine).length ?? 0,
  };

  return (
    <Page
      title="Papers"
      description="Your own papers and everything you read. Formulas pulled from them go into the lab marked as mine or paper, apart from generated ones."
      actions={
        <>
          <Button variant="secondary" onClick={() => load(true)} aria-label="Sync">
            <RotateCw />
          </Button>
          <Button onClick={() => setAdding(true)} data-shortcut="new">
            <Plus /> Add paper
          </Button>
        </>
      }
    >
      <div className="flex items-center gap-3">
        <Tabs
          value={shelf}
          onValueChange={(v) => navigate({ search: v === "library" ? { shelf: "library" } : {} })}
        >
          <TabsList>
            <Tab value="mine">My work ({counts.mine})</Tab>
            <Tab value="library">Library ({counts.library})</Tab>
          </TabsList>
        </Tabs>
        <div className="relative ml-auto w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-muted" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search titles, authors, tags"
            className="pl-8"
          />
        </div>
      </div>

      {error && (
        <Callout tone="warn" title="Lab repo not synced">
          {error}
        </Callout>
      )}

      {!ready || list === null ? (
        <div className="flex justify-center p-8">
          <Spinner />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title={
            q ? "Nothing matches" : shelf === "mine" ? "None of your papers yet" : "The library is empty"
          }
          description={
            shelf === "mine"
              ? "Scan your divisor-wave-papers clone, drop a PDF or TeX you wrote, or add your GitHub repos and OEIS entries."
              : "Drop a PDF, paste an arXiv id, an MIT link or any other URL."
          }
          action={
            <Button onClick={() => setAdding(true)}>
              <Plus /> Add paper
            </Button>
          }
        />
      ) : (
        <div className="grid gap-2">
          {shown.map((p) => (
            <PaperRow key={p.id} paper={p} />
          ))}
        </div>
      )}

      <AddPaperDialog
        open={adding}
        onOpenChange={setAdding}
        defaultMine={shelf === "mine"}
        onAdded={(p) => {
          load();
          if (p && p.mine !== (shelf === "mine")) navigate({ search: p.mine ? {} : { shelf: "library" } });
        }}
      />
    </Page>
  );
}

function PaperRow({ paper: p }: { paper: Paper }) {
  const kinds = [...new Set(p.files.map((f) => f.kind))];
  return (
    <Link to="/papers/$paperId" params={{ paperId: p.id }} className="block">
      <Card className="flex items-start gap-3 p-3 transition-colors hover:bg-surface-sunken">
        <FileText className="mt-0.5 size-4 shrink-0 text-ink-muted" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{p.title || p.id}</div>
          <div className="truncate text-xs text-ink-muted">{byline(p) || p.url}</div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          <Badge>{KIND_LABEL[p.kind]}</Badge>
          {kinds.map((k) => (
            <Badge key={k} tone="good">
              {k.toUpperCase()}
            </Badge>
          ))}
          {p.fetch_error && (
            <Badge tone="warn" title={p.fetch_error}>
              fetch failed
            </Badge>
          )}
          {p.extracted_batch && <Badge tone="good">in lab</Badge>}
        </div>
      </Card>
    </Link>
  );
}
