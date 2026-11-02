export const meta = {
  title: "Agent task board",
  description: "A kanban board of an agent's tasks: drag cards between columns, run work, approve reviews.",
};

import { type DragEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  CheckCircle2,
  Inbox,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Wrench,
} from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Status = "backlog" | "queued" | "running" | "review" | "done";
type Priority = "low" | "normal" | "high";

interface Task {
  id: string;
  title: string;
  detail: string;
  status: Status;
  priority: Priority;
  agent: string;
  tools: string[];
  progress: number;
  steps: string[];
  error?: string;
}

const COLUMNS: { id: Status; label: string; icon: ReactNode }[] = [
  { id: "backlog", label: "Backlog", icon: <Inbox /> },
  { id: "queued", label: "Queued", icon: <ArrowDown /> },
  { id: "running", label: "Running", icon: <Play /> },
  { id: "review", label: "Needs review", icon: <AlertTriangle /> },
  { id: "done", label: "Done", icon: <CheckCircle2 /> },
];

const AGENTS = ["Builder", "Researcher", "Reviewer"];

const PRIORITY_TONE = { low: "neutral", normal: "neutral", high: "warn" } as const;

const SEED: Task[] = [
  {
    id: "T-101",
    title: "Reproduce the crash when exporting a large PDF",
    detail: "Export the 400-page sample and capture the stack trace.",
    status: "running",
    priority: "high",
    agent: "Builder",
    tools: ["shell", "python"],
    progress: 42,
    steps: ["Cloned repo at main", "Installed deps (2m 14s)", "Running export…"],
  },
  {
    id: "T-102",
    title: "Summarize open issues tagged performance",
    detail: "Group by symptom and link duplicates.",
    status: "running",
    priority: "normal",
    agent: "Researcher",
    tools: ["github", "web"],
    progress: 71,
    steps: ["Fetched 38 issues", "Clustered into 6 symptoms", "Drafting summary…"],
  },
  {
    id: "T-103",
    title: "Add a test for the date parsing fix",
    detail: "Two-digit years before 1970 should not roll into the next century.",
    status: "review",
    priority: "high",
    agent: "Builder",
    tools: ["edit", "pytest"],
    progress: 100,
    steps: ["Wrote test_two_digit_year.py", "Red on base, green on fix", "Waiting for approval to commit"],
  },
  {
    id: "T-104",
    title: "Check whether the docs mention the new flag",
    detail: "Search the docs site for --offline and draft a paragraph if missing.",
    status: "review",
    priority: "low",
    agent: "Researcher",
    tools: ["web"],
    progress: 100,
    steps: ["Searched 112 pages", "Not documented anywhere", "Draft ready"],
    error: "Couldn't open the versioned docs for 0.1.x (404)",
  },
  {
    id: "T-105",
    title: "Bump the CI runner image",
    detail: "ubuntu-22.04 to ubuntu-24.04 across all workflows.",
    status: "queued",
    priority: "normal",
    agent: "Builder",
    tools: ["edit", "github"],
    progress: 0,
    steps: [],
  },
  {
    id: "T-106",
    title: "Review PR #412 for race conditions",
    detail: "Focus on the job queue's cancel path.",
    status: "queued",
    priority: "high",
    agent: "Reviewer",
    tools: ["github", "read"],
    progress: 0,
    steps: [],
  },
  {
    id: "T-107",
    title: "Profile startup time on a cold cache",
    detail: "Find what the first 3 seconds go to.",
    status: "backlog",
    priority: "low",
    agent: "Builder",
    tools: ["shell"],
    progress: 0,
    steps: [],
  },
  {
    id: "T-108",
    title: "Collect forum reports about slow sync on large folders",
    detail: "",
    status: "backlog",
    priority: "normal",
    agent: "Researcher",
    tools: ["web"],
    progress: 0,
    steps: [],
  },
  {
    id: "T-109",
    title: "Rename the settings keys to kebab-case",
    detail: "Migrate old keys on load.",
    status: "done",
    priority: "normal",
    agent: "Builder",
    tools: ["edit", "pytest"],
    progress: 100,
    steps: ["Renamed 14 keys", "Added migration", "All 212 tests pass"],
  },
];

const NEXT: Partial<Record<Status, Status>> = { backlog: "queued", queued: "running", running: "review", review: "done" };

export default function Prototype() {
  const [tasks, setTasks] = useState<Task[]>(SEED);
  const [query, setQuery] = useState("");
  const [agent, setAgent] = useState("all");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<Status | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [paused, setPaused] = useState(false);

  // Running tasks tick forward and land in review when they finish.
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => {
      setTasks((ts) =>
        ts.map((task) => {
          if (task.status !== "running") return task;
          const progress = Math.min(100, task.progress + 2 + Math.round(Math.random() * 4));
          if (progress < 100) return { ...task, progress };
          return { ...task, progress, status: "review", steps: [...task.steps, "Finished, waiting for review"] };
        }),
      );
    }, 900);
    return () => clearInterval(t);
  }, [paused]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter(
      (t) =>
        (agent === "all" || t.agent === agent) &&
        (!q || t.title.toLowerCase().includes(q) || t.id.toLowerCase().includes(q)),
    );
  }, [tasks, query, agent]);

  const move = (id: string, status: Status) =>
    setTasks((ts) =>
      ts.map((t) => {
        if (t.id !== id || t.status === status) return t;
        const progress = status === "done" ? 100 : status === "backlog" || status === "queued" ? 0 : t.progress;
        const steps = status === "running" && t.steps.length === 0 ? ["Started"] : t.steps;
        return { ...t, status, progress, steps };
      }),
    );

  const remove = (id: string) => {
    setTasks((ts) => ts.filter((t) => t.id !== id));
    setOpenId(null);
    toast(`Deleted ${id}`);
  };

  const onDrop = (e: DragEvent, status: Status) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || dragId;
    if (id) move(id, status);
    setDragId(null);
    setOverCol(null);
  };

  const running = tasks.filter((t) => t.status === "running").length;
  const review = tasks.filter((t) => t.status === "review").length;
  const open = tasks.find((t) => t.id === openId) ?? null;

  return (
    <div className="flex min-h-full flex-col gap-5 p-6">
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Badge tone={paused ? "warn" : "good"}>
              <span className="size-1.5 rounded-full bg-current" />
              {paused ? "Paused" : `${running} running`}
            </Badge>
            {review > 0 && <Badge tone="warn">{review} waiting on you</Badge>}
          </span>
        }
        title="Agent tasks"
        description="Drag a card to another column, or use its menu. Running work advances on its own."
        actions={
          <>
            <Button variant="secondary" onClick={() => setPaused((p) => !p)}>
              {paused ? <Play /> : <Square />}
              {paused ? "Resume" : "Pause all"}
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Plus /> New task
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-muted" />
          <Input
            size="sm"
            className="pl-8"
            placeholder="Filter by title or ID"
            aria-label="Filter tasks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <SegmentedControl
          aria-label="Agent"
          size="sm"
          value={agent}
          onValueChange={setAgent}
          options={[{ value: "all", label: "All agents" }, ...AGENTS.map((a) => ({ value: a, label: a }))]}
        />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[repeat(5,minmax(240px,1fr))] gap-3 overflow-x-auto pb-2">
        {COLUMNS.map((col) => {
          const items = visible.filter((t) => t.status === col.id);
          return (
            <section
              key={col.id}
              aria-label={col.label}
              onDragOver={(e) => {
                e.preventDefault();
                setOverCol(col.id);
              }}
              onDragLeave={() => setOverCol((c) => (c === col.id ? null : c))}
              onDrop={(e) => onDrop(e, col.id)}
              className={cn(
                "flex min-h-80 flex-col gap-2 rounded-surface border bg-surface-sunken p-2 transition-colors",
                overCol === col.id && dragId && "border-accent bg-accent/10",
              )}
            >
              <header className="flex items-center gap-2 px-1.5 py-1 text-sm font-medium [&_svg]:size-4 [&_svg]:text-ink-muted">
                {col.icon}
                {col.label}
                <span className="ml-auto text-xs font-normal text-ink-muted tabular-nums">{items.length}</span>
              </header>
              {items.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  dragging={dragId === t.id}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", t.id);
                    e.dataTransfer.effectAllowed = "move";
                    setDragId(t.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverCol(null);
                  }}
                  onOpen={() => setOpenId(t.id)}
                  onMove={(s) => move(t.id, s)}
                  onDelete={() => remove(t.id)}
                />
              ))}
              {items.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-ink-muted">
                  {dragId ? "Drop here" : "Nothing here"}
                </p>
              )}
            </section>
          );
        })}
      </div>

      {visible.length === 0 && tasks.length > 0 && (
        <EmptyState
          icon={<Search />}
          title="No tasks match"
          description="Try a different filter."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery("");
                setAgent("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      )}

      <TaskDialog task={open} onClose={() => setOpenId(null)} onMove={move} onDelete={remove} />
      <NewTaskDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={(t) => {
          setTasks((ts) => [t, ...ts]);
          toast.success(`Added ${t.id} to ${t.status === "queued" ? "the queue" : "the backlog"}`);
        }}
        nextId={`T-${110 + tasks.length}`}
      />
    </div>
  );
}

function TaskCard({
  task,
  dragging,
  onDragStart,
  onDragEnd,
  onOpen,
  onMove,
  onDelete,
}: {
  task: Task;
  dragging: boolean;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
  onOpen: () => void;
  onMove: (s: Status) => void;
  onDelete: () => void;
}) {
  const next = NEXT[task.status];
  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        "group flex cursor-grab flex-col gap-2 rounded-control border bg-surface-raised p-3 shadow-surface active:cursor-grabbing",
        dragging && "opacity-40",
      )}
    >
      <div className="flex items-start gap-2">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left text-sm leading-snug hover:underline">
          {task.title}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon" className="-mt-1 -mr-1 size-7" aria-label="Task actions" />}
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <MenuItem onClick={onOpen}>Open details</MenuItem>
            <MenuSeparator />
            <MenuLabel>Move to</MenuLabel>
            <MenuRadioGroup value={task.status} onValueChange={(v) => onMove(v as Status)}>
              {COLUMNS.map((c) => (
                <MenuRadioItem key={c.id} value={c.id}>
                  {c.label}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
            <MenuSeparator />
            <MenuItem icon={<Trash2 />} tone="danger" onClick={onDelete}>
              Delete
            </MenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {task.status === "running" && (
        <div className="flex items-center gap-2">
          <Progress value={task.progress} className="flex-1" />
          <span className="w-8 text-right font-mono text-xs text-ink-muted">{task.progress}%</span>
        </div>
      )}
      {task.error && (
        <p className="flex items-start gap-1.5 text-xs text-bad">
          <AlertTriangle className="mt-px size-3.5 shrink-0" />
          {task.error}
        </p>
      )}

      <div className="flex items-center gap-1.5">
        <Avatar name={task.agent} icon={<Bot />} tone="accent" size="sm" />
        <span className="font-mono text-xs text-ink-muted">{task.id}</span>
        {task.priority === "high" && (
          <Badge tone={PRIORITY_TONE.high}>
            <ArrowUp className="size-3" />
            High
          </Badge>
        )}
        {next && (
          <Button
            size="sm"
            variant={task.status === "review" ? "primary" : "ghost"}
            className="ml-auto h-6 px-2 text-xs opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[keep=true]:opacity-100"
            data-keep={task.status === "review"}
            onClick={() => onMove(next)}
          >
            {task.status === "review" ? "Approve" : task.status === "running" ? "Finish" : task.status === "queued" ? "Start" : "Queue"}
          </Button>
        )}
      </div>
    </article>
  );
}

function TaskDialog({
  task,
  onClose,
  onMove,
  onDelete,
}: {
  task: Task | null;
  onClose: () => void;
  onMove: (id: string, s: Status) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <Dialog open={task !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        {task && (
          <>
            <DialogHeader>
              <DialogTitle>{task.title}</DialogTitle>
              <DialogDescription>
                {task.id} · {task.agent} · {COLUMNS.find((c) => c.id === task.status)?.label}
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="flex flex-col gap-4 text-sm">
              {task.detail && <p className="text-ink-muted">{task.detail}</p>}
              <div className="flex flex-wrap gap-1.5">
                {task.tools.map((tool) => (
                  <Badge key={tool}>
                    <Wrench className="size-3" />
                    {tool}
                  </Badge>
                ))}
                <Badge tone={PRIORITY_TONE[task.priority]}>{task.priority} priority</Badge>
              </div>
              {task.status === "running" && <Progress value={task.progress} />}
              {task.error && <p className="rounded-control bg-bad/10 px-3 py-2 text-bad">{task.error}</p>}
              <div>
                <h3 className="mb-2 text-xs font-medium text-ink-muted">Activity</h3>
                {task.steps.length === 0 ? (
                  <p className="text-ink-muted">Not started yet.</p>
                ) : (
                  <ol className="flex flex-col gap-1.5 border-l pl-3">
                    {task.steps.map((s, i) => (
                      <li key={s} className={cn(i === task.steps.length - 1 ? "text-ink" : "text-ink-muted")}>
                        {s}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="danger" className="mr-auto" onClick={() => onDelete(task.id)}>
                <Trash2 /> Delete
              </Button>
              {task.status === "review" && (
                <Button variant="secondary" onClick={() => onMove(task.id, "queued")}>
                  Send back
                </Button>
              )}
              {NEXT[task.status] && (
                <Button
                  onClick={() => {
                    const next = NEXT[task.status];
                    if (next) onMove(task.id, next);
                  }}
                >
                  Move to {COLUMNS.find((c) => c.id === NEXT[task.status])?.label}
                </Button>
              )}
              <DialogClose render={<Button variant="secondary" />}>Close</DialogClose>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const AGENT_ITEMS = AGENTS.map((a) => ({ value: a, label: a }));
const PRIORITY_ITEMS = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
];

function NewTaskDialog({
  open,
  onOpenChange,
  onCreate,
  nextId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreate: (t: Task) => void;
  nextId: string;
}) {
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [agent, setAgent] = useState("Builder");
  const [priority, setPriority] = useState<Priority>("normal");

  const submit = (status: Status) => {
    if (!title.trim()) return;
    onCreate({
      id: nextId,
      title: title.trim(),
      detail: detail.trim(),
      status,
      priority,
      agent,
      tools: [],
      progress: 0,
      steps: [],
    });
    setTitle("");
    setDetail("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit("queued");
          }}
        >
          <DialogHeader>
            <DialogTitle>New task</DialogTitle>
            <DialogDescription>Queue it to start next, or park it in the backlog.</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-3">
            <Field>
              <FieldLabel>What should the agent do?</FieldLabel>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
            </Field>
            <Field>
              <FieldLabel>Details</FieldLabel>
              <Textarea value={detail} onChange={(e) => setDetail(e.target.value)} rows={3} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Agent</FieldLabel>
                <Select items={AGENT_ITEMS} value={agent} onValueChange={(v) => v && setAgent(v)}>
                  <SelectTrigger />
                  <SelectContent>
                    {AGENT_ITEMS.map((a) => (
                      <SelectItem key={a.value} value={a.value}>
                        {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Priority</FieldLabel>
                <Select items={PRIORITY_ITEMS} value={priority} onValueChange={(v) => v && setPriority(v as Priority)}>
                  <SelectTrigger />
                  <SelectContent>
                    {PRIORITY_ITEMS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" disabled={!title.trim()} onClick={() => submit("backlog")}>
              Add to backlog
            </Button>
            <Button type="submit" disabled={!title.trim()}>
              Queue it
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
