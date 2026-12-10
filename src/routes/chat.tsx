import { createFileRoute } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { Message } from "@/components/agent/message";
import { PromptInput } from "@/components/agent/prompt-input";
import { Suggestions } from "@/components/agent/suggestions";
import { Thread, ThreadWelcome } from "@/components/agent/thread";
import { ToolCall } from "@/components/agent/tool-call";
import { TurnError, TurnStopped, TypingIndicator } from "@/components/agent/turn-status";
import {
  Activity,
  Eye,
  Lightbulb,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Star,
  Wrench,
  X,
} from "@/components/icons";
import { ChatWidget } from "@/components/lab/chat-widget";
import { TexText } from "@/components/lab/lab-bits";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBackend } from "@/lib/backend";
import { plotTypeInfo } from "@/lib/divisor";
import { type ChatContext, contextLabel } from "@/lib/formula-chat";
import { type LabStatus, lab, type RunEngine } from "@/lib/lab";
import { type ChatMessage, type ChatTool, useLabChat } from "@/stores/lab-chat";

export const Route = createFileRoute("/chat")({ component: ChatPage });

const IDEAS = [
  { title: "What are the strongest supported zero/pole results?", icon: <Star /> },
  { title: "Propose 3 new sieves with g(k)=k^2+1 and test them", icon: <Lightbulb /> },
  { title: "Which formula families have the most open hypotheses?", icon: <Search /> },
  { title: "Show the top 5 formulas by score and explain what they share", icon: <Sparkles /> },
];

/** Formula-making starters, when the chat was opened from the Plot page. */
const FORMULA_IDEAS = (c: ChatContext) => [
  {
    title: `Suggest 3 formulas that look good as a ${plotTypeInfo(c.plot_type).label.toLowerCase()}`,
    icon: <Sparkles />,
  },
  { title: "Make a divisor-wave version of the formula on the page", icon: <Lightbulb /> },
  { title: "Something with an infinite series that converges fast", icon: <Star /> },
  { title: "Plot the formula on the page and say what's interesting about it", icon: <Eye /> },
];

const ENGINES: { value: RunEngine; label: string }[] = [
  { value: "unsloth", label: "Unsloth" },
  { value: "claude", label: "Claude" },
];

/** Talk to the lab agent; it can search, show and add formulas and test hypotheses. */
function ChatPage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const { engine, setEngine, messages, send, stop, reset, context, setContext } = useLabChat();
  const [prompt, setPrompt] = useState("");
  const [status, setStatus] = useState<LabStatus | null>(null);
  const busy = messages.some((m) => m.state === "streaming");

  useEffect(() => {
    if (!ready) return;
    lab.status().then(setStatus, () => {});
  }, [ready]);

  const engineNote = (() => {
    if (!status) return null;
    if (engine === "claude") {
      const c = status.engines.claude;
      return c.ready
        ? null
        : c.found
          ? "Claude Code was found but isn't ready."
          : "Claude Code isn't installed here.";
    }
    const u = status.engines.unsloth;
    return u.ready
      ? null
      : (u.error ?? (u.reachable ? "No model is loaded in Unsloth Studio." : `Can't reach ${u.url}.`));
  })();

  const submit = (text: string) => {
    if (!text.trim() || busy) return;
    setPrompt("");
    void send(text.trim());
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b px-6 py-3">
        <h1 className="text-base font-semibold">Chat</h1>
        <SegmentedControl
          aria-label="Engine"
          size="sm"
          value={engine}
          onValueChange={setEngine}
          options={ENGINES.map((e) => ({ ...e, disabled: busy }))}
        />
        <Button
          variant="secondary"
          size="sm"
          className="ml-auto"
          onClick={reset}
          disabled={messages.length === 0}
        >
          <Plus /> New chat
        </Button>
      </header>

      {context && (
        <div className="flex items-center gap-2 border-b px-6 py-2 text-xs text-ink-muted">
          <Sparkles className="size-3.5 text-accent" />
          <span>
            Making formulas for <span className="text-ink">{contextLabel(context)}</span>
          </span>
          <button
            type="button"
            aria-label="Stop making formulas for this plot"
            onClick={() => setContext(null)}
            className="ml-1 rounded p-0.5 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <Thread>
        {engineNote && <Callout tone="warn">{engineNote}</Callout>}
        {messages.length === 0 ? (
          context ? (
            <ThreadWelcome
              icon={<Sparkles />}
              title="Make a formula"
              description="Describe what you want. The agent suggests formulas for this plot type, draws each one, and you pick, plot or save them."
            >
              <Suggestions items={FORMULA_IDEAS(context)} onSelect={submit} />
            </ThreadWelcome>
          ) : (
            <ThreadWelcome
              icon={<MessageSquare />}
              title="Ask the lab"
              description="The agent reads and writes the formula database: it can search, show and add formulas, test hypotheses and list the top results."
            >
              <Suggestions items={IDEAS} onSelect={submit} />
            </ThreadWelcome>
          )
        ) : (
          messages.map((m) => <Turn key={m.id} message={m} />)
        )}
      </Thread>

      <div className="mx-auto w-full max-w-3xl px-4 pb-4">
        <PromptInput
          value={prompt}
          onValueChange={setPrompt}
          onSubmit={submit}
          busy={busy}
          onStop={stop}
          disabled={!ready}
          placeholder={
            context ? "Describe the formula you want…" : "Ask about formulas, hypotheses or results…"
          }
          maxRows={8}
        />
      </div>
    </div>
  );
}

function Turn({ message: m }: { message: ChatMessage }) {
  if (m.role === "user") return <Message from="user">{m.content}</Message>;
  const empty = m.parts.length === 0;
  return (
    <Message
      from="assistant"
      name={m.engine === "unsloth" ? "Unsloth" : m.engine === "claude" ? "Claude" : undefined}
    >
      <div className="flex flex-col gap-3">
        {empty && m.state === "streaming" && <TypingIndicator />}
        {m.parts.map((p, i) =>
          p.kind === "text" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: parts only ever append
            <TexText key={i}>{p.text}</TexText>
          ) : p.kind === "widget" ? (
            <ChatWidget key={`w${p.widget.id}`} widget={p.widget} />
          ) : (
            <LabToolCall key={p.tool.id} tool={p.tool} />
          ),
        )}
        {m.state === "stopped" && <TurnStopped />}
        {m.state === "error" && <TurnError title="The reply failed">{m.error}</TurnError>}
      </div>
    </Message>
  );
}

function toolIcon(name: string): ReactNode {
  const n = name.toLowerCase();
  if (n.includes("search")) return <Search />;
  if (n.includes("show") || n.includes("get")) return <Eye />;
  if (n.includes("add")) return <Plus />;
  if (n.includes("test")) return <Activity />;
  if (n.includes("top")) return <Star />;
  if (n.includes("suggest") || n.includes("plot")) return <Sparkles />;
  return <Wrench />;
}

/** One short line from the call's arguments: the query, the formula id, the statement. */
function argSummary(name: string, raw: unknown): string | undefined {
  let args = raw;
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {}
  }
  if (args == null) return undefined;
  if (name === "suggest_formulas") {
    try {
      const fs = (args as { formulas: unknown }).formulas;
      const list: { name?: string }[] = typeof fs === "string" ? JSON.parse(fs) : (fs as never);
      const names = list.map((f) => f?.name).filter(Boolean);
      return names.length ? names.join(", ") : `${list.length} formulas`;
    } catch {}
  }
  if (name === "plot_formula") {
    const a = args as { name?: string; latex?: string };
    return (a.name || a.latex || "").slice(0, 80) || undefined;
  }
  if (typeof args !== "object") return String(args).slice(0, 80);
  const first = Object.values(args as Record<string, unknown>).find(
    (v) => typeof v === "string" || typeof v === "number",
  );
  return first === undefined ? undefined : String(first).slice(0, 80);
}

function LabToolCall({ tool }: { tool: ChatTool }) {
  return (
    <ToolCall
      name={tool.name}
      title={argSummary(tool.name, tool.args)}
      icon={toolIcon(tool.name)}
      status={tool.status}
      input={tool.args}
      output={tool.status === "error" ? undefined : tool.result}
      error={tool.status === "error" ? tool.result || "The tool failed." : undefined}
    />
  );
}
