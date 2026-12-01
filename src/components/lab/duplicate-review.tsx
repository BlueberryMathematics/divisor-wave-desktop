import { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBadge } from "@/components/lab/lab-bits";
import { OriginBadge } from "@/components/lab/origin-bits";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useBackend } from "@/lib/backend";
import {
  type DuplicateDecision,
  type DuplicateFormula,
  type DuplicateGroup,
  type DuplicateMember,
  type Duplicates,
  type LabDb,
  lab,
} from "@/lib/lab";

const fmt = (v: number | null | undefined) =>
  v == null ? "?" : Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toPrecision(4);

/** One line on how a duplicate relates to the group's formula. */
export function howLabel(m: Pick<DuplicateMember, "how" | "factor" | "exponent">): string {
  switch (m.how) {
    case "form":
      return "Same form (up to β, m)";
    case "values":
    case "same":
      return "Same values";
    case "scaled":
      return `|f| = ${fmt(m.factor)} · |g|`;
    case "power":
      return `|f| = ${Math.abs((m.factor ?? 1) - 1) < 1e-6 ? "" : `${fmt(m.factor)} · `}|g|^${fmt(m.exponent)}`;
    default:
      return "Linked through another member";
  }
}

const EXACT = new Set(["form", "values", "same"]);

function decision(
  g: DuplicateGroup,
  m: DuplicateMember,
  d: DuplicateDecision["decision"],
): DuplicateDecision {
  return {
    formula_id: m.id,
    duplicate_of: g.canonical.id,
    decision: d,
    how: m.how,
    factor: m.factor,
    exponent: m.exponent,
  };
}

function FormulaLine({ f }: { f: DuplicateFormula }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge>#{f.id}</Badge>
        <span className="font-medium">{f.name}</span>
        <OriginBadge origin={f.origin} />
        <StatusBadge status={f.status} />
        <span className="text-xs text-ink-muted tabular-nums">
          {f.score == null ? "no score" : `score ${f.score.toFixed(2)}`}
          {f.hypotheses > 0 && ` · ${f.hypotheses} hypothes${f.hypotheses === 1 ? "is" : "es"}`}
          {f.family && ` · ${f.family}`}
        </span>
      </div>
      <div className="overflow-x-auto text-sm">
        <Tex>{f.latex}</Tex>
      </div>
    </div>
  );
}

function GroupCard({
  g,
  busy,
  onDecide,
}: {
  g: DuplicateGroup;
  busy: boolean;
  onDecide: (ds: DuplicateDecision[]) => void;
}) {
  const exact = g.members.filter((m) => m.state === "pending" && EXACT.has(m.how));
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <CardTitle className="mb-1 text-xs font-medium text-ink-muted">
            Stands for the group · {g.canonical.shape}
          </CardTitle>
          <FormulaLine f={g.canonical} />
        </div>
        {exact.length > 1 && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => onDecide(exact.map((m) => decision(g, m, "merge")))}
          >
            Merge {exact.length} exact
          </Button>
        )}
      </CardHeader>
      <CardBody className="flex flex-col divide-y">
        {g.members.map((m) => (
          <div key={m.id} className="flex flex-wrap items-start gap-3 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <Badge tone={EXACT.has(m.how) ? "warn" : "neutral"} className="mb-1">
                {howLabel(m)}
              </Badge>
              <FormulaLine f={m} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {m.state === "pending" && (
                <>
                  <Button size="sm" disabled={busy} onClick={() => onDecide([decision(g, m, "merge")])}>
                    Merge
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onDecide([decision(g, m, "separate")])}
                  >
                    Keep separate
                  </Button>
                </>
              )}
              {m.state === "queued" && <Badge tone="warn">Queued for tester</Badge>}
              {m.state === "merged" && (
                <>
                  <Badge tone="good">Merged</Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onDecide([decision(g, m, "separate")])}
                  >
                    Undo
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

const SHOW = [
  { value: "pending", label: "To review" },
  { value: "all", label: "All groups" },
];

export function DuplicateReview({ db }: { db: LabDb }) {
  const ready = useBackend((s) => s.status.state === "ready");
  const [data, setData] = useState<Duplicates | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState("pending");

  const load = useCallback(() => {
    lab.duplicates(db).then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e) => setError(String(e)),
    );
  }, [db]);

  useEffect(() => {
    if (!ready || db === "scratch") return;
    setData(null);
    load();
  }, [ready, load]);

  const decide = async (ds: DuplicateDecision[]) => {
    setBusy(true);
    try {
      const res = await lab.decideDuplicates(ds);
      if (res.batch.error) toast.error("Queued here only", { description: res.batch.error });
      else
        toast.success(
          res.writer ? `Saved ${ds.length} decision(s)` : `Queued ${ds.length} decision(s) for tester`,
        );
      load();
    } catch (e) {
      toast.error("Couldn't save", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const groups = useMemo(
    () => (data?.groups ?? []).filter((g) => show === "all" || g.pending > 0),
    [data, show],
  );

  if (db === "scratch")
    return (
      <Callout>
        Duplicates are reviewed on the shared lab, since that's where decisions land. Switch to Shared above.
      </Callout>
    );
  if (error) return <Callout tone="bad">{error}</Callout>;
  if (!data)
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <Spinner size="sm" /> Fingerprinting the formulas (about a minute the first time, cached after)…
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl aria-label="Show" size="sm" value={show} onValueChange={setShow} options={SHOW} />
        <span className="text-sm text-ink-muted tabular-nums">
          {data.pending} to review in {data.groups.filter((g) => g.pending > 0).length} groups · {data.merged}{" "}
          merged · {data.kept_separate} kept separate · {data.formulas} formulas checked
        </span>
      </div>
      <p className="text-xs text-ink-muted">
        Found three ways: the same canonical form (β and m choices, factor order), the same values at fixed
        points, or the same function up to a constant factor or an exponent, with zeros and poles on 2..60
        lining up. Merging marks a formula as a repeat; nothing is deleted and its scores and hypotheses stay
        with it.
        {!data.writer && " Decisions made here are queued for tester, which owns the shared lab."}
      </p>
      {groups.length === 0 && (
        <EmptyState title="Nothing to review" description="Every group found so far has been decided." />
      )}
      {groups.map((g) => (
        <GroupCard key={g.canonical.id} g={g} busy={busy} onDecide={decide} />
      ))}
    </div>
  );
}
