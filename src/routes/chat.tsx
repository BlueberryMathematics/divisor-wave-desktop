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
} from "@/components/icons";
import { TexText } from "@/components/lab/lab-bits";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBackend } from "@/lib/backend";
import { type LabStatus, lab, type RunEngine } from "@/lib/lab";
import { type ChatMessage, type ChatTool, useLabChat } from "@/stores/lab-chat";

export const Route = createFileRoute("/chat")({ component: ChatPage });

const IDEAS = [
  { title: "What are the strongest supported zero/pole results?", icon: <Star /> },
  { title: "Propose 3 new sieves with g(k)=k^2+1 and test them", icon: <Lightbulb /> },
  { title: "Which formula families have the most open hypotheses?", icon: <Search /> },
  { title: "Show the top 5 formulas by score and explain what they share", icon: <Sparkles /> },
];

const ENGINES: { value: RunEngine; label: string }[] = [
  { value: "unsloth", label: "Unsloth" },
  { value: "claude", label: "Claude" },
];

/** Talk to the lab agent; it can search, show and add formulas and test hypotheses. */
function ChatPage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const { engine, setEngine, messages, send, stop, reset } = useLabChat();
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

      <Thread>
        {engineNote && <Callout tone="warn">{engineNote}</Callout>}
        {messages.length === 0 ? (
          <ThreadWelcome
            icon={<MessageSquare />}
            title="Ask the lab"
            description="The agent reads and writes the formula database: it can search, show and add formulas, test hypotheses and list the top results."
          >
            <Suggestions items={IDEAS} onSelect={submit} />
          </ThreadWelcome>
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
          placeholder="Ask about formulas, hypotheses or results…"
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
  return <Wrench />;
}

/** One short line from the call's arguments: the query, the formula id, the statement. */
function argSummary(args: unknown): string | undefined {
  if (args == null) return undefined;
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
      title={argSummary(tool.args)}
      icon={toolIcon(tool.name)}
      status={tool.status}
      input={tool.args}
      output={tool.status === "error" ? undefined : tool.result}
      error={tool.status === "error" ? tool.result || "The tool failed." : undefined}
    />
  );
}
