import { useEffect, useRef, useState } from "react";
import { Bot, Brain, FileText, Globe, Paperclip, RotateCcw } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { CopyButton } from "@/components/ui/copy-button";
import { IconButton } from "@/components/ui/icon-button";
import { defineDemo } from "../gallery/types";
import { CodeBlock } from "./code-block";
import { ContextMeter } from "./context-meter";
import { Message } from "./message";
import { PromptInput, PromptToggle } from "./prompt-input";
import { Reasoning } from "./reasoning";
import { Sources } from "./sources";
import { Suggestions } from "./suggestions";
import { Thread, ThreadWelcome } from "./thread";
import { ToolApproval, ToolCall } from "./tool-call";
import { TurnStopped, TypingIndicator } from "./turn-status";
import { UsageStats } from "./usage-stats";

type Phase = "idle" | "waiting" | "thinking" | "tool" | "approval" | "answering" | "done" | "stopped";

const THOUGHT =
  "They want the window size remembered between launches. Tauri has an official window-state plugin, so I should check whether the project already registers it before suggesting code.";
const ANSWER =
  "Good news: the project already registers the window-state plugin in lib.rs, so size and position are saved on close and restored on launch. If you also want to remember whether the window was maximized, pass the flags explicitly:";
const CODE = `.plugin(
  tauri_plugin_window_state::Builder::new()
    .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
    .build(),
)`;

/** A scripted agent run, to see the conversation pieces working together. */
function AgentChat() {
  const [prompt, setPrompt] = useState("");
  const [question, setQuestion] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [thought, setThought] = useState(0);
  const [words, setWords] = useState(0);
  const [think, setThink] = useState(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const answerWords = ANSWER.split(" ");

  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
  const clear = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: cancel pending steps on unmount only
  useEffect(() => clear, []);

  useEffect(() => {
    if (phase === "thinking") {
      if (thought < THOUGHT.length) later(30, () => setThought((n) => n + 5));
      else later(300, () => setPhase("tool"));
    } else if (phase === "tool") {
      later(900, () => setPhase("approval"));
    } else if (phase === "answering") {
      if (words < answerWords.length) later(45, () => setWords((n) => n + 1));
      else later(200, () => setPhase("done"));
    }
  });

  const send = (text: string) => {
    clear();
    setQuestion(text);
    setPrompt("");
    setThought(0);
    setWords(0);
    setPhase("waiting");
    later(600, () => setPhase(think ? "thinking" : "tool"));
  };
  const busy = !["idle", "done", "stopped"].includes(phase);
  const toolStatus = phase === "tool" ? "running" : phase === "approval" ? "approval" : "done";

  return (
    <div className="flex h-[34rem] w-full flex-col overflow-hidden rounded-surface border bg-surface glass:border-rim">
      <Thread>
        {question == null ? (
          <ThreadWelcome
            icon={<Bot />}
            title="Ask the project anything"
            description="This is a scripted run: it thinks, asks to read a file, then answers."
          >
            <Suggestions
              columns={1}
              onSelect={send}
              items={[{ title: "Can the app remember its window size?", icon: <FileText /> }]}
            />
          </ThreadWelcome>
        ) : (
          <>
            <Message from="user">{question}</Message>
            <Message
              from="assistant"
              avatar={<Avatar name="Assistant" tone="accent" size="sm" icon={<Bot />} />}
              actionsVisible={phase === "done"}
              actions={
                phase === "done" && (
                  <>
                    <CopyButton text={`${ANSWER}\n\n${CODE}`} />
                    <IconButton
                      label="Regenerate"
                      size="sm"
                      icon={<RotateCcw />}
                      onClick={() => send(question)}
                    />
                    <UsageStats
                      className="ml-2"
                      tokensPerSecond={47.2}
                      outputTokens={186}
                      inputTokens={2_940}
                      timeToFirstTokenMs={410}
                      durationMs={6_800}
                    />
                  </>
                )
              }
            >
              <div className="flex flex-col gap-3">
                {phase === "waiting" && <TypingIndicator />}
                {thought > 0 && (
                  <Reasoning streaming={phase === "thinking"} durationMs={2_400}>
                    {THOUGHT.slice(0, thought)}
                  </Reasoning>
                )}
                {["tool", "approval", "answering", "done"].includes(phase) && (
                  <ToolCall
                    name="read_file"
                    title="src-tauri/src/lib.rs"
                    icon={<FileText />}
                    status={toolStatus}
                    durationMs={toolStatus === "done" ? 140 : undefined}
                    input={{ path: "src-tauri/src/lib.rs" }}
                    output={
                      toolStatus === "done"
                        ? ".plugin(tauri_plugin_window_state::Builder::new().build())"
                        : undefined
                    }
                  >
                    {phase === "approval" && (
                      <ToolApproval
                        onAllow={() => setPhase("answering")}
                        onAlwaysAllow={() => setPhase("answering")}
                        onDeny={() => setPhase("stopped")}
                      >
                        Let the assistant read <code className="font-mono text-xs">lib.rs</code>?
                      </ToolApproval>
                    )}
                  </ToolCall>
                )}
                {words > 0 && <p>{answerWords.slice(0, words).join(" ")}</p>}
                {phase === "done" && (
                  <>
                    <CodeBlock language="rust" code={CODE} />
                    <Sources
                      sources={[
                        { title: "Window state plugin", url: "https://v2.tauri.app/plugin/window-state/" },
                        { title: "lib.rs", url: "https://github.com/tauri-apps/plugins-workspace" },
                      ]}
                    />
                  </>
                )}
                {phase === "stopped" && <TurnStopped>Stopped. The file wasn't read.</TurnStopped>}
              </div>
            </Message>
          </>
        )}
      </Thread>
      <div className="mx-auto w-full max-w-3xl px-4 pb-4">
        <PromptInput
          value={prompt}
          onValueChange={setPrompt}
          onSubmit={send}
          busy={busy}
          onStop={() => {
            clear();
            setPhase("stopped");
          }}
          toolbar={
            <>
              <IconButton label="Attach files" size="sm" icon={<Paperclip />} />
              <PromptToggle pressed={think} onPressedChange={setThink} icon={<Brain />}>
                Think
              </PromptToggle>
              <PromptToggle pressed={false} onPressedChange={() => {}} icon={<Globe />}>
                Search
              </PromptToggle>
              <span className="ml-auto pr-1">
                <ContextMeter used={question ? 3_126 : 0} total={32_768} />
              </span>
            </>
          }
        />
      </div>
    </div>
  );
}

export default defineDemo({
  name: "Agent chat",
  description:
    "Everything in this collection together, in a scripted run: welcome and suggestions, thinking, a tool call that asks first, a streamed answer with code, sources and stats. Try Stop, Deny and the theme switcher mid-run.",
  category: "Messages",
  examples: [{ title: "Scripted run", wide: true, render: () => <AgentChat /> }],
});
