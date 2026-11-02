import { defineDemo } from "../gallery/types";
import { Shimmer } from "./shimmer";

export default defineDemo({
  name: "Shimmer",
  description: "Text with light sweeping across it. Says 'working on it' more quietly than a spinner.",
  category: "Feedback",
  examples: [
    { title: "Status label", render: () => <Shimmer className="text-sm">Searching the web…</Shimmer> },
  ],
});
