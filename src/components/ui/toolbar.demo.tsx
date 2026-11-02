import { useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  Redo2,
  Underline,
  Undo2,
} from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "./toolbar";
import { Tooltip } from "./tooltip";

function Formatting() {
  const [marks, setMarks] = useState<string[]>(["bold"]);
  const [align, setAlign] = useState("left");
  const toggle = (m: string) => setMarks((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]));
  const mark = (id: string, label: string, keys: string, icon: React.ReactNode) => (
    <Tooltip content={label} shortcut={keys}>
      <ToolbarButton
        aria-label={label}
        aria-pressed={marks.includes(id)}
        data-pressed={marks.includes(id) || undefined}
        onClick={() => toggle(id)}
      >
        {icon}
      </ToolbarButton>
    </Tooltip>
  );
  return (
    <Toolbar aria-label="Formatting">
      <ToolbarGroup className="flex gap-0.5">
        <ToolbarButton aria-label="Undo">
          <Undo2 />
        </ToolbarButton>
        <ToolbarButton aria-label="Redo" disabled>
          <Redo2 />
        </ToolbarButton>
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup className="flex gap-0.5">
        {mark("bold", "Bold", "mod+b", <Bold />)}
        {mark("italic", "Italic", "mod+i", <Italic />)}
        {mark("underline", "Underline", "mod+u", <Underline />)}
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup className="flex gap-0.5">
        {(
          [
            ["left", AlignLeft],
            ["center", AlignCenter],
            ["right", AlignRight],
          ] as const
        ).map(([value, Icon]) => (
          <ToolbarButton
            key={value}
            aria-label={`Align ${value}`}
            aria-pressed={align === value}
            data-pressed={align === value || undefined}
            onClick={() => setAlign(value)}
          >
            <Icon />
          </ToolbarButton>
        ))}
      </ToolbarGroup>
    </Toolbar>
  );
}

export default defineDemo({
  name: "Toolbar",
  description:
    "A row of related controls that counts as one Tab stop; arrow keys move inside it. Use pressed state for toggles.",
  category: "Navigation",
  examples: [{ title: "Text formatting", render: () => <Formatting /> }],
});
