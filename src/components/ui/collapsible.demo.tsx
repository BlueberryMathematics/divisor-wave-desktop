import { defineDemo } from "../gallery/types";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "./collapsible";

export default defineDemo({
  name: "Collapsible",
  description:
    "One section that opens and closes, with an animated height. ToolCall and Reasoning are built on it.",
  category: "Layout",
  examples: [
    {
      title: "Disclosure",
      render: () => (
        <Collapsible className="w-full max-w-sm">
          <CollapsibleTrigger className="font-medium">Advanced settings</CollapsibleTrigger>
          <CollapsiblePanel>
            <p className="pt-2 pl-5 text-sm text-ink-muted">
              Seed, top-k and repetition penalty live here, out of the way until someone needs them.
            </p>
          </CollapsiblePanel>
        </Collapsible>
      ),
    },
  ],
});
