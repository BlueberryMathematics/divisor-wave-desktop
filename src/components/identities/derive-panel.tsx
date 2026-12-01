import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Check, Play, Search, XCircle } from "@/components/icons";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useBackend } from "@/lib/backend";
import {
  type Candidate,
  type DeriveResult,
  derivations,
  describeDerivation,
  fmtError,
  type Identity,
  identities,
  type Operation,
} from "@/lib/identities";

type Verdict = "kept" | "discarded";

/** Pick seed identities and operations, search, then keep or discard what passed the numeric check. */
export function DerivePanel({ onKept }: { onKept?: () => void }) {
  const [all, setAll] = useState<Identity[]>([]);
  const [ops, setOps] = useState<Operation[]>([]);
  const [q, setQ] = useState("");
  const [seeds, setSeeds] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>(["subst", "log"]);
  const [depth, setDepth] = useState<"1" | "2" | "3">("1");
  const [limit, setLimit] = useState(30);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DeriveResult | null>(null);
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  const [error, setError] = useState<string | null>(null);

  const ready = useBackend((s) => s.status.state === "ready");
  useEffect(() => {
    if (!ready) return;
    identities
      .list({})
      .then((d) => setAll(d.items.filter((i) => i.kind !== "definition" && i.status === "verified")));
    derivations.ops().then(setOps, (e) => setError(String(e)));
  }, [ready]);

  const shown = useMemo(() => {
    const ql = q.toLowerCase().trim();
    return all.filter((i) => !ql || `${i.id} ${i.name} ${i.tags.join(" ")}`.toLowerCase().includes(ql));
  }, [all, q]);

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const run = () => {
    setRunning(true);
    setError(null);
    setVerdicts({});
    derivations
      .run({ seeds, ops: picked, depth: Number(depth), limit, budget: 90 })
      .then(setResult, (e) => setError(String(e)))
      .finally(() => setRunning(false));
  };

  const keep = (items: Candidate[]) =>
    derivations.keep(items).then(
      (r) => {
        setVerdicts((v) => ({ ...v, ...Object.fromEntries(r.kept.map((id) => [id, "kept" as const])) }));
        for (const x of r.rejected) toast.error(`Not kept: ${x.reason}`);
        if (r.kept.length) {
          toast.success(
            `Kept ${r.kept.length} ${r.shared ? "in the shared lab" : "here, queued for the lab writer"}`,
          );
          onKept?.();
        }
      },
      (e) => toast.error(String(e)),
    );

  const pending = result?.candidates.filter((c) => !verdicts[c.id]) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Seeds</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-muted" />
              <Input
                size="sm"
                className="pl-8"
                placeholder="Filter verified identities…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Filter seeds"
              />
            </div>
            <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
              {shown.map((i) => (
                <Checkbox
                  key={i.id}
                  checked={seeds.includes(i.id)}
                  onCheckedChange={() => toggle(seeds, setSeeds, i.id)}
                >
                  <span className="truncate">{i.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-ink-muted">{i.origin}</span>
                </Checkbox>
              ))}
            </div>
            <p className="text-xs text-ink-muted">{seeds.length} picked</p>
          </CardBody>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Operations</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              {ops.map((o) => (
                <Checkbox
                  key={o.name}
                  checked={picked.includes(o.name)}
                  onCheckedChange={() => toggle(picked, setPicked, o.name)}
                >
                  <span className="font-medium">{o.label}</span>
                  <span className="text-xs text-ink-muted">{o.help}</span>
                </Checkbox>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-ink-muted">Depth</span>
              <SegmentedControl
                aria-label="Depth"
                size="sm"
                value={depth}
                onValueChange={setDepth}
                options={[
                  { value: "1", label: "1" },
                  { value: "2", label: "2" },
                  { value: "3", label: "3" },
                ]}
              />
              <span className="text-sm text-ink-muted">Keep at most</span>
              <Input
                size="sm"
                type="number"
                min={1}
                max={300}
                className="w-20"
                value={limit}
                onChange={(e) => setLimit(Math.max(1, Math.min(300, Number(e.target.value) || 1)))}
                aria-label="Candidate limit"
              />
              <Button className="ml-auto" disabled={running || !seeds.length || !picked.length} onClick={run}>
                {running ? <Spinner size="sm" /> : <Play />} Derive
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>

      {error && <Callout tone="bad">{error}</Callout>}

      {result && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <span>
            {result.stats.kept} passed of {result.stats.tried} tried in {result.stats.seconds}s
          </span>
          <span>·</span>
          <span>
            {result.stats.failed} failed, {result.stats.error} errored, {result.stats.duplicate} duplicates,{" "}
            {result.stats.trivial} trivial, {result.stats.too_big} too big
          </span>
          {result.out_of_time && <Badge tone="warn">stopped at the time limit</Badge>}
          {pending.length > 1 && (
            <Button size="sm" variant="secondary" className="ml-auto" onClick={() => keep(pending)}>
              <Check /> Keep all {pending.length}
            </Button>
          )}
        </div>
      )}

      {result?.candidates.map((c) => (
        <Card key={c.id} className={verdicts[c.id] === "discarded" ? "opacity-50" : undefined}>
          <CardBody className="flex flex-col gap-2 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{c.name}</span>
              <Badge tone="good">verified</Badge>
              <span className="text-xs text-ink-muted tabular-nums">err {fmtError(c.max_error)}</span>
              <span className="text-xs text-ink-muted">depth {c.depth}</span>
              <div className="ml-auto flex gap-1">
                {verdicts[c.id] === "kept" ? (
                  <Link
                    to="/identities/$identityId"
                    params={{ identityId: c.id }}
                    className="text-sm text-accent hover:underline"
                  >
                    Kept, open
                  </Link>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => keep([c])}>
                      <Check /> Keep
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setVerdicts((v) => ({ ...v, [c.id]: "discarded" }))}
                    >
                      <XCircle /> Discard
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <Tex>{`${c.lhs} = ${c.rhs}`}</Tex>
            </div>
            <p className="font-mono text-xs text-ink-muted">{describeDerivation(c.derivation)}</p>
            {c.conditions && <p className="text-xs text-ink-muted">Conditions: {c.conditions}</p>}
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
