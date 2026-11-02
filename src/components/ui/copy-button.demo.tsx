import { defineDemo } from "../gallery/types";
import { CopyButton } from "./copy-button";

export default defineDemo({
  name: "CopyButton",
  description:
    "Copies text and turns into a check for two seconds. Pass a function to build long text only on click.",
  category: "Inputs",
  examples: [
    {
      title: "Copy a command",
      render: () => (
        <div className="flex items-center gap-2 rounded-item border bg-surface-sunken py-1 pr-1 pl-3 font-mono text-xs">
          npm create stack-template@latest
          <CopyButton text="npm create stack-template@latest" />
        </div>
      ),
    },
  ],
});
