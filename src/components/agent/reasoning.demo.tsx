import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { defineDemo } from "../gallery/types";
import { Reasoning } from "./reasoning";

const THOUGHT =
  "The user wants the sidebar to remember its width. Local storage is enough; no backend needed. The resizable panel already exposes onLayout, so I can persist there and read it back on mount. Edge case: a stored width wider than the window, so clamp it. ";

function Live() {
  const [n, setN] = useState(0);
  const [streaming, setStreaming] = useState(false);
  useEffect(() => {
    if (!streaming) return;
    const t = setInterval(
      () =>
        setN((x) => {
          if (x >= THOUGHT.length * 2) {
            setStreaming(false);
            return x;
          }
          return x + 6;
        }),
      40,
    );
    return () => clearInterval(t);
  }, [streaming]);
  return (
    <div className="flex w-full flex-col gap-3">
      <Button
        size="sm"
        className="w-fit"
        onClick={() => {
          setN(0);
          setStreaming(true);
        }}
      >
        Think again
      </Button>
      <Reasoning streaming={streaming} durationMs={(n / 6) * 40}>
        {(THOUGHT + THOUGHT).slice(0, n) || "…"}
      </Reasoning>
    </div>
  );
}

export default defineDemo({
  name: "Reasoning",
  description:
    "The model's thinking. Opens and shimmers while it streams, folds itself away as 'Thought for 12s' when done, and stays the way the user left it once they toggle it.",
  category: "Agent",
  examples: [
    { title: "Live", wide: true, render: () => <Live /> },
    {
      title: "Finished",
      wide: true,
      render: () => (
        <Reasoning streaming={false} durationMs={12_300}>
          {THOUGHT}
        </Reasoning>
      ),
    },
  ],
});
