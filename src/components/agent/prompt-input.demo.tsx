import { useEffect, useState } from "react";
import { Brain, Globe, Paperclip } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { defineDemo } from "../gallery/types";
import { AttachmentChip, AttachmentList } from "./attachment";
import { ContextMeter } from "./context-meter";
import { PromptInput, PromptToggle } from "./prompt-input";

function Composer() {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [think, setThink] = useState(true);
  const [web, setWeb] = useState(false);
  const [files, setFiles] = useState(["notes.md", "screenshot.png"]);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setBusy(false), 2500);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <div className="flex w-full flex-col gap-2">
      <PromptInput
        value={value}
        onValueChange={setValue}
        busy={busy}
        onStop={() => setBusy(false)}
        onSubmit={() => {
          setValue("");
          setBusy(true);
        }}
        header={
          files.length > 0 && (
            <AttachmentList>
              {files.map((f) => (
                <AttachmentChip
                  key={f}
                  name={f}
                  kind={f.endsWith(".png") ? "image" : "text"}
                  size={f.endsWith(".png") ? 482_000 : 3_200}
                  onRemove={() => setFiles((x) => x.filter((n) => n !== f))}
                />
              ))}
            </AttachmentList>
          )
        }
        toolbar={
          <>
            <IconButton label="Attach files" size="sm" icon={<Paperclip />} />
            <PromptToggle pressed={think} onPressedChange={setThink} icon={<Brain />}>
              Think
            </PromptToggle>
            <PromptToggle pressed={web} onPressedChange={setWeb} icon={<Globe />}>
              Search
            </PromptToggle>
            <span className="ml-auto pr-1">
              <ContextMeter used={21_400} total={32_768} cached={6_000} />
            </span>
          </>
        }
      />
      <p className="text-xs text-ink-muted">
        Enter sends, Shift+Enter adds a line. Send something to see Stop.
      </p>
    </div>
  );
}

export default defineDemo({
  name: "PromptInput",
  description:
    "The message box: grows with its text, Enter sends (IME-safe), Send turns into Stop while the agent works. Slots for attachments above and a toolbar below. PromptToggle is the pill for Think, Search and friends.",
  category: "Prompt",
  examples: [{ title: "Full composer", wide: true, render: () => <Composer /> }],
});
