import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Page } from "@/components/app-shell";
import { ChevronLeft, Star, X } from "@/components/icons";
import { StatusBadge, TexText } from "@/components/lab/lab-bits";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useBackend } from "@/lib/backend";
import { ago, followRun, isActive, lab, type RunRound, type RunWithRounds } from "@/lib/lab";

export const Route = createFileRoute("/lab/runs/$runId")({ component: RunPage });

const POLL_MS = 30_000;

function RunPage() {
  const { runId } = Route.useParams();
  const ready = useBackend((s) => s.status.state === "ready");
  const [run, setRun] = useState<RunWithRounds | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastRound = useRef(-1);

  const reload = useCallback(() => {
    lab.run(runId).then(
      (r) => {
        setRun(r);
        setError(null);
      },
      (e) => setError(String(e)),
    );
  }, [runId]);

  useEffect(() => {
    if (!ready) return;
    reload();
  }, [ready, reload]);

  const where = run?.where;
  const active = run ? isActive(run) : false;

  // Local runs stream; refetch the rounds whenever a new one lands. Tester runs poll.
  useEffect(() => {
    if (!ready || !active) return;
    if (where === "local") {
      const ctrl = new AbortController();
      followRun(
        runId,
        (r) => {
          setRun((prev) => (prev ? { ...prev, ...r, rounds: prev.rounds } : prev));
          if (r.round !== lastRound.current || !isActive(r)) {
            lastRound.current = r.round;
            reload();
          }
        },
        ctrl.signal,
      ).catch(() => {});
      return () => ctrl.abort();
    }
    const t = setInterval(reload, POLL_MS);
    return () => clearInterval(t);
  }, [ready, active, where, runId, reload]);

  const rounds = Array.isArray(run?.rounds) ? run.rounds : [];
  const total = typeof run?.rounds === "number" ? run.rounds : rounds.length;
  const target = Math.max(total, run?.round ?? 0);

  const cancel = async () => {
    try {
      await lab.cancelRun(runId);
      reload();
    } catch (e) {
      toast.error("Couldn't cancel", { description: String(e) });
    }
  };

  return (
    <Page
      title={
        run
          ? `${run.where === "tester" ? "Tester" : "This Mac"} · ${run.engine === "claude" ? "Claude" : "Unsloth"} run`
          : "Run"
      }
      description={
        <Link to="/lab" className="inline-flex items-center gap-1 hover:text-accent">
          <ChevronLeft className="size-3.5" /> Lab
        </Link>
      }
      actions={
        active && (
          <Button variant="secondary" onClick={cancel}>
            <X /> Cancel
          </Button>
        )
      }
    >
      {error && (
        <Callout tone="bad" title="Couldn't load the run">
          {error}
        </Callout>
      )}
      {!run && !error && <Spinner />}
      {run && (
        <>
          <Card>
            <CardBody className="flex flex-col gap-3 pt-5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <StatusBadge status={run.state} />
                <span>
                  {run.mode === "orchestrate"
                    ? `Orchestrating ${run.workers} workers`
                    : run.mode === "identities"
                      ? "Identity proposals"
                      : "Research loop"}
                </span>
                {run.theme && <span className="text-ink-muted">“{run.theme}”</span>}
                <span className="ml-auto text-xs text-ink-muted">
                  started {ago(run.created)} · updated {ago(run.updated)}
                </span>
              </div>
              <div className="flex gap-6 text-sm tabular-nums">
                <span>
                  Round <b>{run.round}</b>/{target}
                </span>
                <span>
                  <b>{run.proposed}</b> proposed
                </span>
                <span>
                  <b>{run.added}</b> added
                </span>
                <span>
                  <b>{run.supported}</b> supported
                </span>
              </div>
              {active && target > 0 && <Progress value={(run.round / target) * 100} />}
            </CardBody>
          </Card>

          {rounds.length === 0 && (
            <p className="text-sm text-ink-muted">
              {active ? "Waiting for the first round…" : "No rounds recorded."}
            </p>
          )}
          {[...rounds].reverse().map((r) => (
            <RoundCard key={r.lead ? "lead" : r.round} round={r} />
          ))}

          {run.log?.length > 0 && (
            <Collapsible>
              <CollapsibleTrigger className="text-ink-muted hover:text-ink">
                Log ({run.log.length} lines)
              </CollapsibleTrigger>
              <CollapsiblePanel>
                <pre className="mt-2 max-h-80 overflow-auto rounded-item bg-surface-sunken p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                  {run.log.join("\n")}
                </pre>
              </CollapsiblePanel>
            </Collapsible>
          )}
        </>
      )}
    </Page>
  );
}

function RoundCard({ round }: { round: RunRound }) {
  const paperWorthy = new Set((round.review?.paper_worthy ?? []).map(String));
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-1">
          <CardTitle>{round.lead ? "Lead's own formulas" : `Round ${round.round}`}</CardTitle>
          <CardDescription>
            {[
              round.focus,
              round.seconds != null && `${Math.round(round.seconds)} s`,
              round.at && ago(round.at),
            ]
              .filter(Boolean)
              .join(" · ")}
          </CardDescription>
          {round.themes?.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {round.themes.map((t) => (
                <Badge key={t}>{t}</Badge>
              ))}
            </div>
          )}
        </div>
      </CardHeader>
      <CardBody className="flex flex-col gap-4">
        <div className="flex flex-col divide-y">
          {round.outcomes?.map((o, i) => (
            <div key={o.id ?? `${o.name}-${i}`} className="flex flex-col gap-1.5 py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {o.id != null &&
                  (typeof o.id === "string" ? (
                    <Link to="/identities/$identityId" params={{ identityId: o.id }}>
                      <Badge>{o.id}</Badge>
                    </Link>
                  ) : (
                    <Badge>#{o.id}</Badge>
                  ))}
                <span className="font-medium">{o.name}</span>
                <StatusBadge status={o.verdict} />
                {o.score != null && (
                  <span className="text-xs text-ink-muted tabular-nums">score {o.score.toFixed(2)}</span>
                )}
                {o.id != null && paperWorthy.has(String(o.id)) && (
                  <Badge tone="good">
                    <Star className="size-3" /> paper-worthy
                  </Badge>
                )}
              </div>
              {o.latex && <Tex block>{o.latex}</Tex>}
              {o.idea && <TexText className="text-sm text-ink-muted">{o.idea}</TexText>}
              {o.predict && (
                <div className="text-sm">
                  <span className="text-xs font-medium text-ink-muted">Prediction </span>
                  <TexText className="inline">{o.predict}</TexText>
                </div>
              )}
              {o.outcome && (
                <div className="text-sm">
                  <span className="text-xs font-medium text-ink-muted">Outcome </span>
                  <TexText className="inline">{o.outcome}</TexText>
                </div>
              )}
            </div>
          ))}
        </div>
        {round.review && (round.review.observations?.length > 0 || round.review.next_focus) && (
          <div className="flex flex-col gap-2 rounded-item bg-surface-sunken p-3 text-sm">
            <span className="text-xs font-medium text-ink-muted">Review</span>
            {round.review.observations?.length > 0 && (
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {round.review.observations.map((obs) => (
                  <li key={obs}>
                    <TexText>{obs}</TexText>
                  </li>
                ))}
              </ul>
            )}
            {round.review.next_focus && (
              <p>
                <span className="font-medium">Next focus: </span>
                {round.review.next_focus}
              </p>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
