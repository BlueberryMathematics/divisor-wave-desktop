import { defineDemo } from "../gallery/types";
import { Badge } from "./badge";

export default defineDemo({
  name: "Badge",
  description: "A short status or count label. Tone carries the meaning; keep the text to a word or two.",
  category: "Display",
  examples: [
    {
      title: "Tones",
      render: () => (
        <>
          <Badge>Neutral</Badge>
          <Badge tone="good">Ready</Badge>
          <Badge tone="warn">Starting</Badge>
          <Badge tone="bad">Failed</Badge>
        </>
      ),
    },
    {
      title: "With a status dot",
      render: () => (
        <Badge tone="good">
          <span className="size-1.5 rounded-full bg-current" />
          Backend ready
        </Badge>
      ),
    },
  ],
});
