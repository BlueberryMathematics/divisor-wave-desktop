import { defineDemo } from "../gallery/types";
import { MemoryBar } from "./memory-bar";

export default defineDemo({
  name: "MemoryBar",
  description: "What's using memory, stacked against what there is. Turns red when the parts don't fit.",
  category: "Models",
  examples: [
    {
      title: "Fits",
      render: () => (
        <MemoryBar
          className="w-full"
          label="GPU memory"
          total={24}
          segments={[
            { label: "Weights", value: 9.4 },
            { label: "KV cache", value: 4.1 },
            { label: "Other", value: 1.2 },
          ]}
        />
      ),
    },
    {
      title: "Doesn't fit",
      render: () => (
        <MemoryBar
          className="w-full"
          label="Unified memory"
          total={32}
          segments={[
            { label: "Weights", value: 26.8 },
            { label: "KV cache", value: 8.5 },
          ]}
        />
      ),
    },
  ],
});
