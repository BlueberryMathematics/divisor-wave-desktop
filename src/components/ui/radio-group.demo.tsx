import { defineDemo } from "../gallery/types";
import { Radio, RadioGroup } from "./radio-group";

export default defineDemo({
  name: "RadioGroup",
  description: "Pick exactly one of a few options. Arrow keys move between them. Use Select for long lists.",
  category: "Inputs",
  examples: [
    {
      title: "Vertical",
      render: () => (
        <RadioGroup defaultValue="system" aria-label="Theme">
          <Radio value="light">Light</Radio>
          <Radio value="dark">Dark</Radio>
          <Radio value="system">Match system</Radio>
        </RadioGroup>
      ),
    },
    {
      title: "Horizontal, with a disabled option",
      render: () => (
        <RadioGroup defaultValue="comfortable" className="flex-row gap-4" aria-label="Density">
          <Radio value="compact">Compact</Radio>
          <Radio value="comfortable">Comfortable</Radio>
          <Radio value="spacious" disabled>
            Spacious
          </Radio>
        </RadioGroup>
      ),
    },
  ],
});
