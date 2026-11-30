import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, Globe, RotateCw, Trash2 } from "@/components/icons";
import { FormulasPanel } from "@/components/papers/formulas-panel";
import { PdfView } from "@/components/papers/pdf-view";
import { TexView } from "@/components/papers/tex-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { ResizableGroup, ResizableHandle, ResizablePanel } from "@/components/ui/resizable";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tab, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { useBackend } from "@/lib/backend";
import { byline, KIND_LABEL, type PaperDetail, papers, pickFiles } from "@/lib/papers";
import { inDesktop } from "@/lib/platform";

export const Route = createFileRoute("/papers/$paperId")({ component: PaperPage });

const POLL_MS = 30_000;

function PaperPage() {
  const { paperId } = Route.useParams();
  const ready = useBackend((s) => s.status.state === "ready");
  const navigate = useNavigate();
  const [paper, setPaper] = useState<PaperDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"pdf" | "tex">("pdf");
  const [chosen, setChosen] = useState<{ pdf?: string; tex?: string }>({});
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    papers.get(paperId).then(
      (p) => {
        setPaper(p);
        setError(null);
      },
      (e) => setError(String(e)),
    );
  }, [paperId]);

  useEffect(() => {
    if (ready) reload();
  }, [ready, reload]);

  // A batch waiting for tester flips to done on a later pull.
  const waiting = paper?.batches.some((b) => b.state === "queued");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(reload, POLL_MS);
    return () => clearInterval(t);
  }, [waiting, reload]);

  const { pdf, tex } = pickFiles(paper?.files ?? [], chosen);
  const shown = view === "tex" || !pdf ? "tex" : "pdf";
  const loadPdf = useCallback(() => papers.fileBytes(paperId, pdf?.name ?? ""), [paperId, pdf?.name]);
  const loadTex = useCallback(() => papers.fileText(paperId, tex?.name ?? ""), [paperId, tex?.name]);

  const open = (url: string) => (inDesktop ? openUrl(url) : window.open(url, "_blank", "noopener"));

  const refresh = async () => {
    setBusy(true);
    try {
      const p = await papers.refresh(paperId);
      if (p.fetch_error) toast("Fetched with a problem", { description: p.fetch_error });
      reload();
    } catch (e) {
      toast.error("Couldn't refresh", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove "${paper?.title || paperId}" from the papers library on every machine?`))
      return;
    try {
      await papers.remove(paperId);
      navigate({ to: "/papers", search: paper?.mine ? {} : { shelf: "library" } });
    } catch (e) {
      toast.error("Couldn't remove it", { description: String(e) });
    }
  };

  if (error)
    return (
      <div className="p-8">
        <Callout tone="bad" title="Couldn't load the paper">
          {error}
        </Callout>
      </div>
    );
  if (!paper)
    return (
      <div className="flex justify-center p-12">
        <Spinner />
      </div>
    );

  const pdfs = paper.files.filter((f) => f.kind === "pdf");
  const texs = paper.files.filter((f) => f.kind === "tex");
  const fileChoices = shown === "pdf" ? pdfs : texs;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start gap-3 border-b px-6 py-3">
        <Link
          to="/papers"
          search={paper.mine ? {} : { shelf: "library" }}
          className="mt-0.5 text-ink-muted hover:text-ink"
          aria-label="Back to papers"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{paper.title || paper.id}</h1>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
            <Badge>{KIND_LABEL[paper.kind]}</Badge>
            {paper.mine && <Badge tone="good">mine</Badge>}
            <span>{byline(paper)}</span>
            {paper.tags.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
            <span>added on {paper.machine}</span>
          </div>
        </div>
        {paper.url && (
          <Button size="sm" variant="ghost" onClick={() => open(paper.url)}>
            <Globe /> Open link
          </Button>
        )}
        {paper.editable && paper.kind !== "pdf" && paper.kind !== "own" && (
          <Button size="sm" variant="ghost" onClick={refresh} disabled={busy} aria-label="Fetch again">
            {busy ? <Spinner size="sm" /> : <RotateCw />}
          </Button>
        )}
        {paper.editable && (
          <Button size="sm" variant="ghost" onClick={remove} aria-label="Remove">
            <Trash2 />
          </Button>
        )}
      </header>

      {(paper.fetch_error || paper.local_note || paper.sync_error) && (
        <div className="px-6 pt-3">
          <Callout tone="warn">{paper.fetch_error || paper.local_note || paper.sync_error}</Callout>
        </div>
      )}

      {paper.files.length === 0 ? (
        <div className="flex flex-col gap-3 p-6 text-sm">
          {paper.abstract && <p className="max-w-3xl leading-relaxed">{paper.abstract}</p>}
          {paper.notes && <p className="text-ink-muted">{paper.notes}</p>}
          <p className="text-ink-muted">Nothing to show in the app for this one, only the link.</p>
        </div>
      ) : (
        <ResizableGroup orientation="horizontal" persistId="paper-viewer" className="min-h-0 flex-1">
          <ResizablePanel defaultSize="64%" minSize={320} className="flex flex-col">
            <div className="flex items-center gap-2 border-b px-3 py-1.5">
              {pdf && tex ? (
                <Tabs value={shown} onValueChange={(v) => setView(v as "pdf" | "tex")}>
                  <TabsList variant="pill">
                    <Tab value="pdf">PDF</Tab>
                    <Tab value="tex">TeX</Tab>
                  </TabsList>
                </Tabs>
              ) : (
                <span className="text-xs text-ink-muted">{shown === "pdf" ? "PDF" : "TeX source"}</span>
              )}
              {fileChoices.length > 1 && (
                <Select
                  value={(shown === "pdf" ? pdf?.name : tex?.name) ?? ""}
                  onValueChange={(v) => v && setChosen((c) => ({ ...c, [shown]: String(v) }))}
                >
                  <SelectTrigger className="ml-auto max-w-80" size="sm" aria-label="File" />
                  <SelectContent>
                    {fileChoices.map((f) => (
                      <SelectItem key={f.name} value={f.name}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {shown === "pdf" && pdf ? (
              <PdfView key={pdf.name} load={loadPdf} className="min-h-0 flex-1" />
            ) : tex ? (
              <TexView key={tex.name} load={loadTex} className="min-h-0 flex-1" />
            ) : null}
          </ResizablePanel>
          {tex && (
            <>
              <ResizableHandle />
              <ResizablePanel defaultSize="36%" minSize={260} className="flex flex-col border-l">
                <FormulasPanel
                  paperId={paper.id}
                  file={texs.length > 1 ? tex.name : ""}
                  mine={paper.mine}
                  batches={paper.batches}
                  onQueued={reload}
                />
              </ResizablePanel>
            </>
          )}
        </ResizableGroup>
      )}
    </div>
  );
}
