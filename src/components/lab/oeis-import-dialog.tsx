import { useState } from "react";
import { Globe, Search } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { lab, type OeisImportResult, type OeisSearchHit, oeisUrl, parseAnums } from "@/lib/lab";
import { cn } from "@/lib/utils";
import { MineBadge, OeisStateBadge } from "./origin-bits";

// only linked from a formula: fetching it is still worth it
const wanted = (h: OeisSearchHit) => !h.have || h.have === "linked";

/** Search oeis.org live and queue the picked entries for the writer to ingest. */
export function OeisImportDialog({
  authors,
  writer,
  onImported,
}: {
  authors: string[];
  writer: boolean;
  onImported: (r: OeisImportResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<OeisSearchHit[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [markMine, setMarkMine] = useState(false);
  const [busy, setBusy] = useState<"search" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{ query: string; next: number | null } | null>(null);

  const search = async (query: string, start = 0) => {
    const text = query.trim();
    if (!text) return;
    setQ(text);
    // "A40, A287324" looks those up by id; "1,9,40" stays a terms search
    const direct = /^[Aa]\d/.test(text) ? parseAnums(text) : null;
    setBusy("search");
    setError(null);
    try {
      const res = await lab.oeisSearch(direct ? direct.map((a) => `id:${a}`).join("|") : text, start);
      setHits((prev) => (start ? [...(prev ?? []), ...res.results] : res.results));
      // asked for by number: pick them; a search result is picked by hand
      if (!start) setPicked(new Set(direct ? res.results.filter(wanted).map((h) => h.anum) : []));
      setLast({ query: text, next: !direct && res.results.length >= 10 ? start + res.results.length : null });
    } catch (e) {
      setError(String(e));
      if (!start) setHits(null);
    } finally {
      setBusy(null);
    }
  };

  const doImport = async () => {
    setBusy("import");
    setError(null);
    try {
      const res = await lab.oeisImport([...picked], markMine ? true : undefined);
      const where = writer ? "added to the lab" : "queued, tester adds them on its next poll";
      toast.success(`${res.items.length} OEIS ${res.items.length === 1 ? "entry" : "entries"} ${where}`, {
        description: res.failed.length
          ? `Skipped ${res.failed.map((f) => `${f.anum} (${f.error})`).join(", ")}`
          : res.batch.error || undefined,
      });
      onImported(res);
      setOpen(false);
      setHits(null);
      setPicked(new Set());
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  };

  const toggle = (anum: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(anum);
      else next.delete(anum);
      return next;
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Globe /> Add from OEIS
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Add from OEIS</DialogTitle>
          <DialogDescription>
            Searches oeis.org from this machine. Picked entries go to the shared lab
            {writer ? "." : " through tester, so they show as queued until it ingests them."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void search(q);
            }}
          >
            <Input
              size="sm"
              className="flex-1"
              placeholder="Terms 1,9,40,120, a keyword, or A-numbers"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="OEIS search"
              autoFocus
            />
            <Button size="sm" type="submit" variant="secondary" disabled={busy !== null || !q.trim()}>
              <Search /> Search
            </Button>
          </form>
          {authors.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              Mine:
              {authors.map((a) => (
                <Button key={a} size="sm" variant="ghost" onClick={() => void search(`author:${a}`)}>
                  author:{a}
                </Button>
              ))}
            </div>
          )}
          {error && <Callout tone="bad">{error}</Callout>}
          {busy === "search" && <Spinner />}
          {hits?.length === 0 && <p className="text-sm text-ink-muted">Nothing on OEIS for that.</p>}
          {hits && hits.length > 0 && (
            <ul className="flex max-h-[50vh] flex-col divide-y overflow-auto rounded-item border">
              {hits.map((h) => (
                <li key={h.anum} className={cn("flex items-start gap-3 p-2.5", !wanted(h) && "opacity-70")}>
                  <Checkbox
                    className="mt-0.5"
                    checked={picked.has(h.anum)}
                    onCheckedChange={(on) => toggle(h.anum, on)}
                    aria-label={`Import ${h.anum}`}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={oeisUrl(h.anum)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-xs text-accent hover:underline"
                      >
                        {h.anum}
                      </a>
                      {h.mine && <MineBadge />}
                      {h.have && <OeisStateBadge state={h.have} />}
                      {h.keywords && <span className="text-xs text-ink-muted">{h.keywords}</span>}
                    </div>
                    <span>{h.name}</span>
                    <span className="truncate font-mono text-xs text-ink-muted">
                      {h.first_terms.join(", ")}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {last?.next != null && (
            <Button
              size="sm"
              variant="ghost"
              className="self-start"
              disabled={busy !== null}
              onClick={() => void search(last.query, last.next ?? 0)}
            >
              More results
            </Button>
          )}
        </DialogBody>
        <DialogFooter className="items-center">
          <Checkbox checked={markMine} onCheckedChange={setMarkMine} className="mr-auto">
            Mark as mine
            {authors.length > 0 && !markMine && (
              <Badge className="ml-1">auto when it mentions {authors.join(", ")}</Badge>
            )}
          </Checkbox>
          <DialogClose render={<Button variant="secondary" size="sm" />}>Cancel</DialogClose>
          <Button size="sm" disabled={picked.size === 0 || busy !== null} onClick={doImport}>
            {busy === "import" ? <Spinner size="sm" /> : null}
            Import {picked.size || ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
