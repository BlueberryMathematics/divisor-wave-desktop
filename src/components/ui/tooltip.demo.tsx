import { Bold, Italic, Underline } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import { IconButton } from "./icon-button";
import { Tooltip } from "./tooltip";

export default defineDemo({
  name: "Tooltip",
  description:
    "A short label on hover or keyboard focus, with an optional shortcut. After the first one opens, its neighbours open instantly.",
  category: "Overlays",
  examples: [
    {
      title: "With shortcuts (hover across them)",
      render: () => (
        <div className="flex items-center gap-0.5 rounded-control border p-0.5">
          <IconButton size="sm" label="Bold" shortcut="mod+b" icon={<Bold />} />
          <IconButton size="sm" label="Italic" shortcut="mod+i" icon={<Italic />} />
          <IconButton size="sm" label="Underline" shortcut="mod+u" icon={<Underline />} />
        </div>
      ),
    },
    {
      title: "On any element",
      render: () => (
        <>
          <Tooltip content="Saved 2 minutes ago">
            <Button variant="secondary">Hover me</Button>
          </Tooltip>
          <Tooltip content="Shown below" side="bottom">
            <Button variant="ghost">Bottom</Button>
          </Tooltip>
        </>
      ),
    },
  ],
});
