import { defineDemo } from "../gallery/types";
import { Separator } from "./separator";

export default defineDemo({
  name: "Separator",
  description: "A rule between groups of content, horizontal or vertical.",
  category: "Layout",
  examples: [
    {
      title: "Horizontal",
      render: () => (
        <div className="flex w-full max-w-xs flex-col gap-3 text-sm">
          <span>Account</span>
          <Separator />
          <span>Billing</span>
        </div>
      ),
    },
    {
      title: "Vertical",
      render: () => (
        <div className="flex h-5 items-center gap-3 text-sm">
          <span>Docs</span>
          <Separator orientation="vertical" />
          <span>Changelog</span>
          <Separator orientation="vertical" />
          <span>Support</span>
        </div>
      ),
    },
  ],
});
