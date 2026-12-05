import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Page } from "@/components/app-shell";
import { Play, RotateCw, Settings2, X } from "@/components/icons";
import { StatusBadge } from "@/components/lab/lab-bits";
import { NumberField } from "@/components/number-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useBackend } from "@/lib/backend";
import {
  ago,
  isActive,
  type LabConfig,
  type LabStatus,
  lab,
  type Run,
  type RunEngine,
  type RunMode,
  type RunWhere,
} from "@/lib/lab";
import { useLabRuns } from "@/stores/lab-runs";

export const Route = createFileRoute("/lab/")({ component: LabPage });

const POLL_MS = 30_000;

/** Lab status, the tester box, and research runs: start one, watch it, open its rounds. */
function LabPage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const [status, setStatus] = useState<LabStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const { runs, load, stopFollowing, error: runsError } = useLabRuns();

  const refresh = useCallback(() => {
    lab.status().then(
      (s) => {
        setStatus(s);
        setStatusError(null);
      },
      (e) => setStatusError(String(e)),
    );
    void load();
  }, [load]);

  // Tester runs have no stream, so poll while the page is open.
  useEffect(() => {
    if (!ready) return;
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => {
      clearInterval(t);
      stopFollowing();
    };
  }, [ready, refresh, stopFollowing]);

  const sync = async () => {
    setSyncing(true);
    try {
      setStatus(await lab.sync());
      void load();
    } catch (e) {
      toast.error("Sync failed", { description: String(e) });
    } finally {
      setSyncing(false);
    }
  };

  const list = Object.values(runs).sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""));

  return (
    <Page
      title="Lab"
      description="Research runs that propose formulas, test hypotheses and score what they find."
      actions={
        <Button variant="secondary" onClick={sync} disabled={!ready || syncing}>
          {syncing ? <Spinner size="sm" label="Syncing" /> : <RotateCw />} Sync
        </Button>
      }
    >
      {statusError && (
        <Callout tone="bad" title="Couldn't read the lab status">
          {statusError}
        </Callout>
      )}
      {status ? <StatusStrip status={status} /> : !statusError && <Spinner />}

      <div className="grid gap-6 md:grid-cols-[1fr_18rem]">
        <StartRun status={status} />
        <Machines status={status} />
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Runs</CardTitle>
            <CardDescription>Local runs stream live; tester runs refresh every 30 s.</CardDescription>
          </div>
        </CardHeader>
        <CardBody className="flex flex-col divide-y">
          {runsError && <Callout tone="bad">{runsError}</Callout>}
          {list.length === 0 && !runsError && (
            <EmptyState title="No runs yet" description="Start one above and it shows up here." />
          )}
          {list.map((run) => (
            <RunRow key={run.id} run={run} />
          ))}
        </CardBody>
      </Card>

      {status && <EngineSettings config={status.config} onSaved={refresh} />}
    </Page>
  );
}

function StatusStrip({ status }: { status: LabStatus }) {
  const { unsloth, claude } = status.engines;
  const c = status.counts;
  const counts: [string, number][] = [
    ["Formulas", c.formulas],
    ["Hypotheses", c.hypotheses],
    ["Supported", c.supported],
    ["Scores", c.scores],
    ["Sequences", c.sequences],
    ["OEIS links", c.oeis_links],
  ];
  return (
    <Card>
      <CardBody className="flex flex-col gap-4 pt-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">{status.machine}</span>
          <Badge tone={status.writer ? "good" : "neutral"}>{status.writer ? "Writer" : "Read only"}</Badge>
          <span className="text-ink-muted">
            {status.repo.present ? `Synced ${ago(status.repo.last_pull)}` : "Repo not cloned"}
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <Badge
              tone={unsloth.ready ? "good" : unsloth.reachable ? "warn" : "bad"}
              title={unsloth.error ?? unsloth.url}
            >
              Unsloth:{" "}
              {unsloth.ready
                ? (unsloth.loaded?.[0] ?? unsloth.model)
                : unsloth.error
                  ? "error"
                  : unsloth.reachable
                    ? "no model loaded"
                    : "unreachable"}
            </Badge>
            <Badge tone={claude.ready ? "good" : claude.found ? "warn" : "bad"} title={claude.path}>
              Claude: {claude.found ? claude.model || "found" : "not found"}
            </Badge>
          </span>
        </div>
        {status.repo.error && <Callout tone="warn">{status.repo.error}</Callout>}
        {unsloth.error && (
          <p className="text-xs text-bad">
            Unsloth: {unsloth.error}
            {!unsloth.has_key && " (no API key set)"}
          </p>
        )}
        <dl className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {counts.map(([label, n]) => (
            <div key={label} className="flex flex-col">
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{n ?? 0}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}

function Machines({ status }: { status: LabStatus | null }) {
  const machines = status?.machines ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Machines</CardTitle>
      </CardHeader>
      <CardBody className="flex flex-col gap-3">
        {machines.length === 0 && <p className="text-sm text-ink-muted">No heartbeats yet.</p>}
        {machines.map((m) => (
          <div key={m.name} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium">{m.name}</span>
              <Badge tone={m.state === "running" ? "warn" : m.state === "idle" ? "good" : "neutral"}>
                {m.state === "running" ? `round ${m.round}/${m.rounds}` : m.state}
              </Badge>
            </div>
            {m.state === "running" && m.rounds > 0 && <Progress value={(m.round / m.rounds) * 100} />}
            <span className="text-xs text-ink-muted">Heartbeat {ago(m.updated)}</span>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function StartRun({ status }: { status: LabStatus | null }) {
  const start = useLabRuns((s) => s.start);
  const [where, setWhere] = useState<RunWhere>("tester");
  const [engine, setEngine] = useState<RunEngine>("unsloth");
  const [mode, setMode] = useState<RunMode>("loop");
  const [rounds, setRounds] = useState<number | null>(3);
  const [perRound, setPerRound] = useState<number | null>(4);
  const [workers, setWorkers] = useState<number | null>(4);
  const [maxMinutes, setMaxMinutes] = useState<number | null>(60);
  const [theme, setTheme] = useState("");
  const [busy, setBusy] = useState(false);

  // Orchestrating means Claude driving Unsloth workers, so it needs the Claude engine.
  const pickEngine = (e: RunEngine) => {
    setEngine(e);
    if (e === "unsloth") setMode("loop");
  };

  const tester = status?.machines.find((m) => m.name === "tester");
  const engineReady = engine === "claude" ? status?.engines.claude.ready : status?.engines.unsloth.ready;

  const submit = async () => {
    setBusy(true);
    try {
      await start({
        where,
        engine,
        mode,
        rounds: rounds ?? 3,
        per_round: perRound ?? 4,
        workers: workers ?? 4,
        max_minutes: maxMinutes ?? 60,
        theme: theme.trim(),
      });
      toast.success(where === "tester" ? "Run requested on tester" : "Run started");
      setTheme("");
    } catch (e) {
      toast.error("Couldn't start the run", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Start a run</CardTitle>
      </CardHeader>
      <CardBody className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-4">
          <Field>
            <FieldLabel>Where</FieldLabel>
            <SegmentedControl
              aria-label="Where"
              size="sm"
              value={where}
              onValueChange={setWhere}
              options={[
                { value: "tester", label: "Tester" },
                { value: "local", label: "This Mac" },
              ]}
            />
          </Field>
          <Field>
            <FieldLabel>Engine</FieldLabel>
            <SegmentedControl
              aria-label="Engine"
              size="sm"
              value={engine}
              onValueChange={pickEngine}
              options={[
                { value: "unsloth", label: "Unsloth" },
                { value: "claude", label: "Claude" },
              ]}
            />
          </Field>
          <Field>
            <FieldLabel>Mode</FieldLabel>
            <SegmentedControl
              aria-label="Mode"
              size="sm"
              value={mode}
              onValueChange={setMode}
              options={[
                { value: "loop", label: "Research loop" },
                { value: "identities", label: "Identities" },
                {
                  value: "orchestrate",
                  label: "Claude orchestrates Unsloth workers",
                  disabled: engine !== "claude",
                },
              ]}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberField label="Rounds" value={rounds} onChange={setRounds} />
          <NumberField label="Per round" value={perRound} onChange={setPerRound} />
          <NumberField label="Workers" value={workers} onChange={setWorkers} />
          <NumberField label="Max minutes" value={maxMinutes} onChange={setMaxMinutes} />
        </div>
        <Field>
          <FieldLabel>Theme</FieldLabel>
          <Input
            size="sm"
            placeholder="Optional, e.g. sieves with g(k) = k^2 + 1"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
          />
        </Field>
        {where === "tester" && tester?.state === "offline" && (
          <Callout tone="warn">Tester looks offline; the run waits until it checks in.</Callout>
        )}
        {where === "tester" && tester?.state === "running" && (
          <Callout tone="info">Tester is busy; this run queues behind the current one.</Callout>
        )}
        {where === "local" && status && !engineReady && (
          <Callout tone="warn">
            The {engine === "claude" ? "Claude" : "Unsloth"} engine isn't ready on this machine.
          </Callout>
        )}
        <div>
          <Button onClick={submit} disabled={busy || !status}>
            {busy ? <Spinner size="sm" label="Starting" /> : <Play />} Start
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function RunRow({ run }: { run: Run }) {
  const cancel = useLabRuns((s) => s.cancel);
  const active = isActive(run);
  return (
    <div className="flex items-center gap-4 py-3">
      <Link
        to="/lab/runs/$runId"
        params={{ runId: run.id }}
        className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-item hover:text-accent"
      >
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge status={run.state} />
          <span className="font-medium">
            {run.where === "tester" ? "Tester" : "This Mac"} ·{" "}
            {run.engine === "claude" ? "Claude" : "Unsloth"}
            {run.mode === "orchestrate" && ` orchestrating ${run.workers} workers`}
            {run.mode === "identities" && " proposing identities"}
          </span>
          {run.theme && <span className="truncate text-ink-muted">“{run.theme}”</span>}
        </div>
        <div className="flex items-center gap-3 text-xs text-ink-muted tabular-nums">
          <span>
            Round {run.round}/{run.rounds}
          </span>
          <span>{run.proposed} proposed</span>
          <span>{run.added} added</span>
          <span>{run.supported} supported</span>
          <span>updated {ago(run.updated)}</span>
        </div>
        {active && run.rounds > 0 && <Progress value={(run.round / run.rounds) * 100} className="max-w-sm" />}
      </Link>
      {active && (
        <IconButton
          size="sm"
          label="Cancel run"
          icon={<X />}
          onClick={() =>
            cancel(run.id).catch((e) => toast.error("Couldn't cancel", { description: String(e) }))
          }
        />
      )}
    </div>
  );
}

const ENGINE_KEYS = ["unsloth_url", "unsloth_model", "claude_model"] as const;
type EngineKey = (typeof ENGINE_KEYS)[number];

function EngineSettings({ config, onSaved }: { config: LabConfig; onSaved: () => void }) {
  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(config), [config]);

  const dirty = ENGINE_KEYS.some((k) => draft[k] !== config[k]);
  const save = async () => {
    setSaving(true);
    try {
      const patch: Partial<LabConfig> = {};
      for (const k of ENGINE_KEYS) if (draft[k] !== config[k]) patch[k] = draft[k];
      await lab.setConfig(patch);
      toast.success("Engine settings saved");
      onSaved();
    } catch (e) {
      toast.error("Couldn't save", { description: String(e) });
    } finally {
      setSaving(false);
    }
  };

  const field = (key: EngineKey, label: string, hint: string) => (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Input size="sm" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  );

  return (
    <Collapsible>
      <CollapsibleTrigger className="text-ink-muted hover:text-ink">
        <Settings2 className="size-3.5" /> Engine settings
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {field("unsloth_url", "Unsloth URL", "OpenAI-compatible endpoint of Unsloth Studio.")}
          {field("unsloth_model", "Unsloth model", "Model id the loop asks for.")}
          {field("claude_model", "Claude model", "Passed to headless Claude Code.")}
        </div>
        <Button className="mt-4" size="sm" onClick={save} disabled={!dirty || saving}>
          Save
        </Button>
      </CollapsiblePanel>
    </Collapsible>
  );
}
