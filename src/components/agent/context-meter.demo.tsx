import { defineDemo } from "../gallery/types";
import { ContextMeter } from "./context-meter";

export default defineDemo({
  name: "ContextMeter",
  description:
    "How full the context window is: accent, then amber past 65%, red past 85%. A ring for toolbars, a bar for panels.",
  category: "Models",
  examples: [
    {
      title: "Ring",
      render: () => (
        <div className="flex items-center gap-5">
          <ContextMeter used={8_200} total={32_768} />
          <ContextMeter used={23_000} total={32_768} cached={4_000} />
          <ContextMeter used={30_100} total={32_768} />
        </div>
      ),
    },
    {
      title: "Bar",
      render: () => <ContextMeter variant="bar" used={91_000} total={131_072} className="w-full" />,
    },
  ],
});
