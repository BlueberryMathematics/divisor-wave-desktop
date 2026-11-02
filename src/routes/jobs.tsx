import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Page } from "@/components/app-shell";
import { Play, Square } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/components/ui/toast";
import { api, apiFetch, useBackend } from "@/lib/backend";
import { readSse } from "@/lib/sse";

export const Route = createFileRoute("/jobs")({ component: Jobs });

/** Mirrors `Job` in backend/src/app_backend/jobs.py. */
interface Job {
  id: string;
  label: string;
  state: "queued" | "running" | "done" | "cancelled" | "failed";
  progress: number;
  message: string;
}

const TONE = {
  queued: "neutral",
  running: "warn",
  done: "good",
  cancelled: "neutral",
  failed: "bad",
} as const;

/** Server-side work with live progress over SSE: the pattern for anything long-running. */
function Jobs() {
  const ready = useBackend((s) => s.status.state === "ready");
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [steps, setSteps] = useState("20");
  const streams = useRef(new Map<string, AbortController>());

  useEffect(() => {
    if (!ready) return;
    api<Job[]>("/api/jobs").then((list) => setJobs(Object.fromEntries(list.map((j) => [j.id, j]))));
  }, [ready]);

  useEffect(() => {
    const map = streams.current;
    return () => {
      for (const c of map.values()) c.abort();
    };
  }, []);

  const follow = async (id: string) => {
    const ctrl = new AbortController();
    streams.current.set(id, ctrl);
    try {
      const res = await apiFetch(`/api/jobs/${id}/events`, { signal: ctrl.signal });
      for await (const ev of readSse(res, ctrl.signal)) {
        const job = JSON.parse(ev.data) as Job;
        setJobs((all) => ({ ...all, [job.id]: job }));
        if (ev.event === "end") {
          if (job.state === "done") toast.success(`${job.label} finished`);
          break;
        }
      }
    } catch (e) {
      if (!ctrl.signal.aborted) toast.error("Lost the job stream", { description: String(e) });
    } finally {
      streams.current.delete(id);
    }
  };

  const start = async () => {
    try {
      const job = await api<Job>("/api/jobs", {
        method: "POST",
        body: JSON.stringify({ label: `Demo job (${steps} steps)`, steps: Number(steps) || 20 }),
      });
      setJobs((all) => ({ ...all, [job.id]: job }));
      void follow(job.id);
    } catch (e) {
      toast.error("Something went wrong", { description: String(e) });
    }
  };

  const cancel = (id: string) =>
    api(`/api/jobs/${id}`, { method: "DELETE" }).catch((e) =>
      toast.error("Something went wrong", { description: String(e) }),
    );

  const list = Object.values(jobs).reverse();

  return (
    <Page title="Jobs">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Start a job</CardTitle>
            <CardDescription>
              Runs in the Python backend and streams progress back as Server-Sent Events.
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody className="flex gap-2">
          <Input
            className="w-28"
            type="number"
            min={1}
            max={500}
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            aria-label="Steps"
          />
          <Button onClick={start} disabled={!ready}>
            <Play /> Start
          </Button>
        </CardBody>
      </Card>

      {list.map((job) => (
        <Card key={job.id} className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium">{job.label}</span>
            <Badge tone={TONE[job.state]}>{job.state}</Badge>
            <span className="ml-auto truncate text-xs text-ink-muted">{job.message}</span>
            {(job.state === "running" || job.state === "queued") && (
              <Button variant="ghost" size="sm" onClick={() => cancel(job.id)}>
                <Square /> Cancel
              </Button>
            )}
          </div>
          <Progress value={job.progress * 100} />
        </Card>
      ))}
    </Page>
  );
}
