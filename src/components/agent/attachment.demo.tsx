import { useEffect, useState } from "react";
import { defineDemo } from "../gallery/types";
import { AttachmentChip, AttachmentList } from "./attachment";

function Uploading() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setP((x) => (x >= 100 ? 0 : x + 4)), 120);
    return () => clearInterval(t);
  }, []);
  return <AttachmentChip name="dataset.jsonl" kind="file" progress={p} size={18_400_000} />;
}

export default defineDemo({
  name: "Attachment",
  description:
    "A file going into a message: icon or thumbnail, size, upload progress, an error, a remove button on hover.",
  category: "Prompt",
  examples: [
    {
      title: "Kinds and states",
      wide: true,
      render: () => (
        <AttachmentList>
          <AttachmentChip name="design-notes.md" kind="text" size={4_210} onRemove={() => {}} />
          <AttachmentChip name="train.py" kind="code" size={12_900} onRemove={() => {}} />
          <Uploading />
          <AttachmentChip name="huge-video.mov" error="Too large (max 50 MB)" onRemove={() => {}} />
        </AttachmentList>
      ),
    },
  ],
});
