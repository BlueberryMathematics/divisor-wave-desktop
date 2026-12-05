import { useCallback, useEffect, useState } from "react";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { batchLabel, type Candidate, defaultPicks, type ImportBatch, papers } from "@/lib/papers";

/** Display formulas pulled from the TeX, and the batches already sent to the lab. */
export function FormulasPanel({
  paperId,
  file,
  mine,
  batches,
  onQueued,
}: {
  paperId: string;
  file: string;
  mine: boolean;
  batches: ImportBatch[];
  onQueued: () => void;
}) {
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [writer, setWriter] = useState<boolean | undefined>();

  const load = useCallback(() => {
    setCands(null);
    setError(null);
    papers.formulas(paperId, file).then(
      (r) => {
        setCands(r.formulas);
        setPicked(defaultPicks(r.formulas));
      },
      (e) => setError(String(e)),
    );
  }, [paperId, file]);

  useEffect(load, [load]);

  const toggle = (i: number, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(i);
      else next.delete(i);
      return next;
    });

  const add = async () => {
    setBusy(true);
    try {
      const res = await papers.extract(paperId, [...picked], file);
      setWriter(res.writer);
      if (res.batch.error) toast.error("Queued here only", { description: res.batch.error });
      else
        toast.success(
          `${res.batch.n} formula${res.batch.n === 1 ? "" : "s"} queued as ${mine ? "mine" : "paper"}`,
          {
            description: res.writer
              ? "This machine is the writer, so it's in the lab now."
              : "Tester adds them on its next poll.",
          },
        );
      onQueued();
    } catch (e) {
      toast.error("Couldn't queue them", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const parsed = cands?.filter((c) => c.parses).length ?? 0;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <h3 className="text-sm font-medium">Formulas</h3>
        {cands && (
          <span className="text-xs text-ink-muted">
            {parsed} of {cands.length} parse
          </span>
        )}
        <Button size="sm" className="ml-auto" disabled={busy || picked.size === 0} onClick={add}>
          {busy ? <Spinner size="sm" /> : null}
          Add {picked.size || ""} to lab
        </Button>
      </div>
      {batches.length > 0 && (
        <ul className="flex flex-col gap-1 border-b px-3 py-2 text-xs">
          {batches.map((b) => (
            <li key={b.id} className="flex items-center gap-2">
              <Badge tone={b.state === "done" ? "good" : "warn"}>{b.state}</Badge>
              <span>{batchLabel(b, writer)}</span>
              <span className="ml-auto text-ink-muted">{b.created?.replace("T", " ")}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <p className="p-3 text-sm text-bad">{error}</p>
        ) : !cands ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : cands.length === 0 ? (
          <p className="p-3 text-sm text-ink-muted">
            No display formulas (equation, align, \[ \] or $$) in this source. Inline math isn't extracted.
          </p>
        ) : (
          <ul className="flex flex-col divide-y">
            {cands.map((c) => (
              <li key={c.index} className="flex gap-2 px-3 py-2">
                <Checkbox
                  className="mt-1"
                  checked={picked.has(c.index)}
                  disabled={!c.parses}
                  onCheckedChange={(on) => toggle(c.index, on)}
                  aria-label={`Formula ${c.index + 1}`}
                />
                <div className="min-w-0 flex-1">
                  <Tex block className="text-sm">
                    {c.lhs ? `${c.lhs} = ${c.latex}` : c.latex}
                  </Tex>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                    {c.parses ? (
                      <Badge tone={c.function ? "good" : "neutral"}>
                        {c.function ? "function" : "parses"}
                      </Badge>
                    ) : (
                      <Badge tone="bad" title={c.error}>
                        not in the lab dialect
                      </Badge>
                    )}
                    {c.file.includes("/") && <span className="truncate">{c.file}</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
