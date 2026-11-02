import { defineDemo } from "../gallery/types";
import { Input, Textarea } from "./input";

export default defineDemo({
  name: "Input",
  description:
    "Single-line Input and multi-line Textarea share one field style. Wrap them in Field for a label and errors.",
  category: "Inputs",
  examples: [
    {
      title: "Sizes",
      render: () => (
        <div className="flex w-full max-w-sm flex-col gap-2">
          <Input size="sm" placeholder="Small" aria-label="Small" />
          <Input placeholder="Medium" aria-label="Medium" />
          <Input size="lg" placeholder="Large" aria-label="Large" />
        </div>
      ),
    },
    {
      title: "States",
      render: () => (
        <div className="flex w-full max-w-sm flex-col gap-2">
          <Input type="number" defaultValue={42} aria-label="Count" />
          <Input disabled value="Disabled" aria-label="Disabled" readOnly />
        </div>
      ),
    },
    {
      title: "Textarea",
      render: () => <Textarea className="max-w-sm" placeholder="Write something…" aria-label="Notes" />,
    },
  ],
});
