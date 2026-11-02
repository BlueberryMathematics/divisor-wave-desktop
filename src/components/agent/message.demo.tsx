import { useState } from "react";
import { Bot, Pencil, RotateCcw, ThumbsUp } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { CopyButton } from "@/components/ui/copy-button";
import { IconButton } from "@/components/ui/icon-button";
import { defineDemo } from "../gallery/types";
import { BranchPicker, Message, ThreadDivider } from "./message";

const VERSIONS = [
  "Tauri builds a native window around your web UI and talks to Rust through commands, so the app ships at a few megabytes instead of carrying a whole browser.",
  "Think of Tauri as a thin native shell: the UI is web code, the heavy lifting is Rust, and the OS's own webview renders it.",
  "Short version: web frontend, Rust backend, system webview. Small binaries, fast startup.",
];

function Conversation() {
  const [v, setV] = useState(0);
  return (
    <div className="flex w-full flex-col gap-5">
      <Message from="user" actions={<IconButton label="Edit" size="sm" icon={<Pencil />} />}>
        What does Tauri actually do?
      </Message>
      <Message
        from="assistant"
        avatar={<Avatar name="Assistant" tone="accent" size="sm" icon={<Bot />} />}
        actionsVisible
        actions={
          <>
            <CopyButton text={VERSIONS[v] ?? ""} />
            <IconButton label="Regenerate" size="sm" icon={<RotateCcw />} />
            <IconButton label="Good answer" size="sm" icon={<ThumbsUp />} />
            <BranchPicker index={v} count={VERSIONS.length} onIndexChange={setV} />
          </>
        }
      >
        {VERSIONS[v]}
      </Message>
    </div>
  );
}

export default defineDemo({
  name: "Message",
  description:
    "One turn. The user's are bubbles, the assistant's run full width. Actions show on hover or focus, and always on the latest turn; BranchPicker steps through regenerated versions.",
  category: "Messages",
  examples: [
    { title: "A turn with actions and versions", wide: true, render: () => <Conversation /> },
    {
      title: "Divider",
      wide: true,
      render: () => (
        <div className="w-full">
          <ThreadDivider>Earlier messages were summarized to save context</ThreadDivider>
        </div>
      ),
    },
  ],
});
