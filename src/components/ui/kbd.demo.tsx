import { defineDemo } from "../gallery/types";
import { Kbd } from "./kbd";

export default defineDemo({
  name: "Kbd",
  description:
    'Keys and shortcuts. `keys="mod+k"` renders ⌘K on macOS and Ctrl K elsewhere, so one string works on every OS.',
  category: "Display",
  examples: [
    {
      title: "Shortcuts",
      render: () => (
        <div className="flex flex-col gap-2 text-sm">
          <span className="flex items-center gap-3">
            <Kbd keys="mod+k" /> Command palette
          </span>
          <span className="flex items-center gap-3">
            <Kbd keys="mod+shift+p" /> Preferences
          </span>
          <span className="flex items-center gap-3">
            <Kbd keys="esc" /> Close
          </span>
        </div>
      ),
    },
    {
      title: "Inline in text",
      render: () => (
        <p className="text-sm text-ink-muted">
          Press <Kbd>Enter</Kbd> to send, <Kbd keys="shift+enter" /> for a new line.
        </p>
      ),
    },
  ],
});
