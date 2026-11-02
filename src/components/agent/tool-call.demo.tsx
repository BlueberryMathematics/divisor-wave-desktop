import { useState } from "react";
import { FileText, Globe, SquareTerminal } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { ToolApproval, ToolCall, ToolGroup, type ToolStatus } from "./tool-call";

function NeedsApproval() {
  const [status, setStatus] = useState<ToolStatus>("approval");
  return (
    <ToolCall
      name="run_command"
      title="npm run build"
      icon={<SquareTerminal />}
      status={status}
      input={{ command: "npm run build", cwd: "~/projects/app" }}
      output={
        status === "done"
          ? "vite v8 building for production...\n✓ 412 modules transformed.\n✓ built in 1.84s"
          : undefined
      }
      durationMs={status === "done" ? 1840 : undefined}
    >
      {status === "approval" && (
        <ToolApproval
          onAllow={() => setStatus("done")}
          onAlwaysAllow={() => setStatus("done")}
          onDeny={() => setStatus("denied")}
        >
          Run <code className="font-mono text-xs">npm run build</code> in your project?
        </ToolApproval>
      )}
    </ToolCall>
  );
}

export default defineDemo({
  name: "ToolCall",
  description:
    "A tool the agent called: name, a human title, status, input and output with copy. It opens itself, and stays open, while it needs approval. ToolGroup folds a run of calls into one line.",
  category: "Agent",
  examples: [
    {
      title: "Needs approval",
      wide: true,
      render: () => (
        <div className="w-full">
          <NeedsApproval />
        </div>
      ),
    },
    {
      title: "Statuses",
      wide: true,
      render: () => (
        <div className="flex w-full flex-col gap-2">
          <ToolCall
            name="web_search"
            title="Searching for “tauri window state plugin”"
            icon={<Globe />}
            status="running"
          />
          <ToolCall
            name="read_file"
            title="src/app-shell.tsx"
            icon={<FileText />}
            status="done"
            durationMs={120}
            input={{ path: "src/components/app-shell.tsx" }}
            output="export function AppShell() { … }"
          />
          <ToolCall
            name="write_file"
            title="src/config.json"
            status="error"
            durationMs={40}
            error="Permission denied: the file is read-only."
          />
        </div>
      ),
    },
    {
      title: "Grouped",
      wide: true,
      render: () => (
        <ToolGroup count={3}>
          <ToolCall name="list_dir" title="src/" status="done" durationMs={30} />
          <ToolCall name="read_file" title="package.json" status="done" durationMs={22} />
          <ToolCall name="grep" title="“useSettings”" status="done" durationMs={95} />
        </ToolGroup>
      ),
    },
  ],
});
