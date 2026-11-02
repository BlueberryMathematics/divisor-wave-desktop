import { useEffect, useState } from "react";
import { Bot, Code2, FileSearch, Lightbulb, MessageSquare } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { defineDemo } from "../gallery/types";
import { Message } from "./message";
import { Suggestions } from "./suggestions";
import { Thread, ThreadWelcome } from "./thread";

const WORDS =
  "Streaming text arrives a few tokens at a time. While you're at the bottom, the thread follows it. Scroll up and it lets go, so you can read in peace, and the round button brings you back to the latest. "
    .repeat(6)
    .split(" ");

function Following() {
  const [n, setN] = useState(0);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setN((x) => (x >= WORDS.length ? x : x + 3)), 60);
    return () => clearInterval(t);
  }, [running]);
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => {
            setN(0);
            setRunning(true);
          }}
        >
          Stream an answer
        </Button>
      </div>
      <div className="flex h-64 flex-col rounded-item border">
        <Thread>
          <Message from="user">Explain how the thread follows new text.</Message>
          <Message from="assistant">{WORDS.slice(0, n).join(" ") || "…"}</Message>
        </Thread>
      </div>
    </div>
  );
}

export default defineDemo({
  name: "Thread",
  description:
    "The scrolling conversation. Follows new text while you're at the bottom, lets go when you scroll up, and offers a jump back. useStickToBottom is exported for custom layouts.",
  category: "Messages",
  examples: [
    { title: "Follows streaming text", wide: true, render: () => <Following /> },
    {
      title: "Welcome and suggestions",
      wide: true,
      render: () => (
        <ThreadWelcome
          icon={<Bot />}
          title="What are we building?"
          description="Ask a question, paste an error, or start from one of these."
        >
          <Suggestions
            onSelect={() => {}}
            items={[
              {
                title: "Explain this repo",
                description: "A tour of the folders and how they connect",
                icon: <FileSearch />,
              },
              { title: "Write a component", description: "With a demo and a test", icon: <Code2 /> },
              { title: "Brainstorm names", description: "For a new app", icon: <Lightbulb /> },
              { title: "Just chat", icon: <MessageSquare /> },
            ]}
          />
        </ThreadWelcome>
      ),
    },
  ],
});
