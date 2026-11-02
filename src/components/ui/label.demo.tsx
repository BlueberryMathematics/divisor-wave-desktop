import { defineDemo } from "../gallery/types";
import { Input } from "./input";
import { Label } from "./label";

export default defineDemo({
  name: "Label",
  description: "A standalone label. Inside a Field, use FieldLabel instead so the ids are wired for you.",
  category: "Inputs",
  examples: [
    {
      title: "With a control",
      render: () => (
        <div className="flex w-full max-w-xs flex-col gap-1.5">
          <Label htmlFor="demo-label-email" required>
            Email
          </Label>
          <Input id="demo-label-email" type="email" placeholder="you@example.com" />
        </div>
      ),
    },
  ],
});
