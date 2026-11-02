import { Copy, MoreHorizontal, Pencil, Trash2 } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { IconButton } from "./icon-button";

export default defineDemo({
  name: "IconButton",
  description: "An icon-only button. `label` is required: it's the accessible name and the hover hint.",
  category: "Inputs",
  examples: [
    {
      title: "Variants",
      render: () => (
        <>
          <IconButton label="Edit" icon={<Pencil />} />
          <IconButton label="Copy" icon={<Copy />} variant="secondary" />
          <IconButton label="Delete" icon={<Trash2 />} variant="danger" />
        </>
      ),
    },
    {
      title: "Small, in a toolbar",
      render: () => (
        <div className="flex items-center gap-0.5 rounded-control border p-0.5">
          <IconButton size="sm" label="Edit" icon={<Pencil />} />
          <IconButton size="sm" label="Copy" icon={<Copy />} />
          <IconButton size="sm" label="More" icon={<MoreHorizontal />} />
        </div>
      ),
    },
  ],
});
