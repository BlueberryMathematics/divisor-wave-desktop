import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  Component,
  type ComponentType,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useState,
} from "react";
import { CodeBlock } from "@/components/agent/code-block";
import { Message } from "@/components/agent/message";
import { PromptInput } from "@/components/agent/prompt-input";
import { Suggestions } from "@/components/agent/suggestions";
import { Thread, ThreadWelcome } from "@/components/agent/thread";
import { ToolCall, type ToolStatus } from "@/components/agent/tool-call";
import { TurnError, TurnStopped, TypingIndicator } from "@/components/agent/turn-status";
import {
  FileText,
  LayoutDashboard,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  SquareTerminal,
  Wrench,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { api, useBackend } from "@/lib/backend";
import { type PrototypeRun, type PrototypeStatus, type RunStep, usePrototypes } from "@/lib/prototype-runs";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/prototype")({
  // A dev tool: Claude writes into src/, which a release build doesn't have.
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: PrototypePage,
});

interface PrototypeModule {
  default: ComponentType;
  meta?: { title?: string; description?: string };
}

// Lazy, so one broken prototype can't take the page down with it.
const modules = import.meta.glob<PrototypeModule>("/src/prototypes/*.tsx");
const slugOf = (path: string) => path.replace(/^.*\/(.+)\.tsx$/, "$1");
const titleOf = (slug: string) => slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

const MODELS = [
  { value: "", label: "Default" },
  { value: "sonnet", label: "Sonnet" },
  { value: "opus", label: "Opus" },
  { value: "haiku", label: "Haiku" },
];

const IDEAS = [
  { title: "A kanban board for an agent's tasks", icon: <LayoutDashboard /> },
  { title: "Settings for an AI assistant: model, temperature, tools and memory", icon: <Wrench /> },
  { title: "A customer support chat with suggested replies", icon: <MessageSquare /> },
  { title: "A monitor for a long training run with loss and progress", icon: <Sparkles /> },
];

/** Describe an idea; headless Claude Code builds it from the component library and it renders here. */
function PrototypePage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const [status, setStatus] = useState<PrototypeStatus | null>(null);
  const { runs, selected, select, start, cancel, follow } = usePrototypes();
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState("");

  useEffect(() => {
    if (!ready) return;
    api<PrototypeStatus>("/api/prototypes/status").then(setStatus, () => {});
    // Re-attach to runs that were going when the page reloaded.
    for (const run of Object.values(usePrototypes.getState().runs)) {
      if (run.state === "running") void follow(run.id);
    }
  }, [ready, follow]);

  const slugs = Object.keys(modules).map(slugOf).sort();
  const thread = Object.values(runs).filter((r) => r.slug === selected);
  const active = thread.find((r) => r.state === "running");

  const send = async (text: string) => {
    setPrompt("");
    try {
      await start(text, { slug: selected ?? undefined, model: model || undefined });
    } catch (e) {
      setPrompt(text);
      setStatus((s) => s && { ...s, available: false, reason: String(e) });
    }
  };

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-60 shrink-0 flex-col border-r">
        <div className="flex flex-col gap-3 p-4">
          <h1 className="text-base font-semibold">Prototypes</h1>
          <Button variant="secondary" size="sm" onClick={() => select(null)} data-shortcut="new">
            <Plus /> New idea
          </Button>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-4">
          {slugs.length === 0 && <p className="px-2 text-xs text-ink-muted">Nothing yet.</p>}
          {slugs.map((slug) => (
            <button
              type="button"
              key={slug}
              onClick={() => select(slug)}
              className={cn(
                "flex w-full items-center gap-2 rounded-item px-2 py-1.5 text-left text-sm hover:bg-surface-sunken",
                selected === slug && "bg-surface-sunken font-medium",
              )}
            >
              <span className="flex-1 truncate">{titleOf(slug)}</span>
              {Object.values(runs).some((r) => r.slug === slug && r.state === "running") && (
                <Spinner size="sm" label="Building" />
              )}
            </button>
          ))}
        </nav>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        {selected ? (
          <Preview slug={selected} building={Boolean(active)} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <ThreadWelcome
              icon={<Sparkles />}
              title="Prototype an idea"
              description="Describe a screen. Claude Code builds it from this app's components, so it follows your theme, style and icons, and it shows up here as it's written."
            >
              <Suggestions items={IDEAS} onSelect={(idea) => setPrompt(idea)} />
            </ThreadWelcome>
          </div>
        )}
      </section>

      <aside className="flex w-[22rem] shrink-0 flex-col border-l">
        <Thread>
          {status && !status.available && (
            <Callout tone="warn" title="Prototyping isn't available">
              {status.reason}
            </Callout>
          )}
          {thread.length === 0 && (
            <p className="text-sm text-ink-muted">
              {selected
                ? "Ask for changes to this prototype."
                : "Your idea and Claude's progress show up here."}
            </p>
          )}
          {thread.map((run) => (
            <RunTurn key={run.id} run={run} claude={status?.claude} />
          ))}
        </Thread>
        <div className="flex flex-col gap-2 p-3">
          <PromptInput
            value={prompt}
            onValueChange={setPrompt}
            onSubmit={send}
            busy={Boolean(active)}
            onStop={() => active && void cancel(active.id)}
            disabled={!status?.available}
            placeholder={selected ? "Describe a change…" : "Describe an idea…"}
            maxRows={8}
          />
          <SegmentedControl
            aria-label="Model"
            size="sm"
            value={model}
            onValueChange={setModel}
            options={MODELS}
          />
        </div>
      </aside>
    </div>
  );
}

function Preview({ slug, building }: { slug: string; building: boolean }) {
  const loader = modules[`/src/prototypes/${slug}.tsx`];
  const [meta, setMeta] = useState<PrototypeModule["meta"]>();
  const Prototype = useMemo(
    () =>
      loader
        ? lazy(async () => {
            const mod = await loader();
            setMeta(mod.meta);
            return { default: mod.default };
          })
        : null,
    [loader],
  );

  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b px-6 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{meta?.title ?? titleOf(slug)}</h2>
          <p className="truncate text-xs text-ink-muted">
            {meta?.description ?? <code className="font-mono">src/prototypes/{slug}.tsx</code>}
          </p>
        </div>
        {building && (
          <span className="flex items-center gap-2 text-xs text-ink-muted">
            <Spinner size="sm" label="Building" /> Building
          </span>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {Prototype ? (
          <PreviewBoundary key={slug}>
            <Suspense
              fallback={
                <Centered>
                  <Spinner />
                </Centered>
              }
            >
              <div className="p-6">
                <Prototype />
              </div>
            </Suspense>
          </PreviewBoundary>
        ) : (
          <Centered>
            {building ? (
              <span className="flex items-center gap-3 text-sm text-ink-muted">
                <TypingIndicator /> Claude is writing the first version…
              </span>
            ) : (
              <span className="text-sm text-ink-muted">
                No file yet: the last run stopped before writing it.
              </span>
            )}
          </Centered>
        )}
      </div>
    </>
  );
}

const Centered = ({ children }: { children: ReactNode }) => (
  <div className="flex h-full min-h-60 items-center justify-center p-8">{children}</div>
);

class PreviewBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="p-6">
        <Callout tone="bad" title="The prototype crashed">
          <span className="font-mono text-xs">{this.state.error.message}</span>
          <span className="mt-1 block">Describe the problem in the chat and Claude can fix it.</span>
        </Callout>
      </div>
    );
  }
}

const TOOL_ICONS: Record<string, ReactNode> = {
  Read: <FileText />,
  Write: <Pencil />,
  Edit: <Pencil />,
  Glob: <Search />,
  Grep: <Search />,
  Bash: <SquareTerminal />,
};

const toolStatus = (s: RunStep["status"]): ToolStatus =>
  s === "running" ? "running" : s === "error" ? "error" : "done";

function RunTurn({ run, claude }: { run: PrototypeRun; claude?: string }) {
  // The final answer arrives as both the last text step and the result; show it once.
  const steps = run.steps.filter(
    (s, i) => !(s.kind === "text" && i === run.steps.length - 1 && s.text === run.result),
  );
  const notLoggedIn = /not logged in|\/login/i.test(run.error);
  return (
    <>
      <Message from="user">{run.idea}</Message>
      <Message from="assistant">
        <div className="flex flex-col gap-2">
          {steps.length === 0 && run.state === "running" && <TypingIndicator />}
          {steps.map((step, i) =>
            step.kind === "text" ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: steps only ever append
              <p key={i} className="text-sm text-ink-muted">
                {step.text}
              </p>
            ) : (
              <ToolCall
                // biome-ignore lint/suspicious/noArrayIndexKey: steps only ever append
                key={i}
                name={step.tool}
                title={step.detail}
                icon={TOOL_ICONS[step.tool] ?? <Wrench />}
                status={toolStatus(step.status)}
              />
            ),
          )}
          {run.state === "done" && (
            <>
              <p>{run.result}</p>
              <p className="text-xs text-ink-muted tabular-nums">
                {[
                  run.duration_ms != null && `${Math.round(run.duration_ms / 1000)}s`,
                  run.cost_usd != null && `$${run.cost_usd.toFixed(2)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </>
          )}
          {run.state === "cancelled" && <TurnStopped />}
          {run.state === "failed" &&
            (notLoggedIn ? (
              <Callout tone="warn" title="Claude Code isn't signed in">
                Sign in once from a terminal, then send again:
                <CodeBlock className="mt-2" language="sh" code={`"${claude ?? "claude"}" auth login`} />
              </Callout>
            ) : (
              <TurnError title="The run failed">{run.error}</TurnError>
            ))}
        </div>
      </Message>
    </>
  );
}
