import { Bot } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Avatar } from "./avatar";

export default defineDemo({
  name: "Avatar",
  description: "A person or an agent. Falls back to initials or an icon until the image loads.",
  category: "Display",
  examples: [
    {
      title: "People and agents",
      render: () => (
        <div className="flex items-center gap-3">
          <Avatar name="Ada Lovelace" size="sm" />
          <Avatar name="Grace Hopper" />
          <Avatar name="Assistant" tone="accent" icon={<Bot />} />
          <Avatar name="Assistant" tone="accent" icon={<Bot />} size="lg" />
        </div>
      ),
    },
  ],
});
