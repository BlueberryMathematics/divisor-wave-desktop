import { Copy, FileText, FolderOpen, Pencil, Trash2 } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "./context-menu";
import { MenuItem, MenuSeparator } from "./dropdown-menu";
import { toast } from "./toast";

const FILES = ["notes.md", "budget.csv", "logo.svg"];

export default defineDemo({
  name: "ContextMenu",
  description:
    "Right-click (or long-press) menu. Desktop users try this on anything they can select, so give rows and items one.",
  category: "Overlays",
  examples: [
    {
      title: "Right-click a file",
      render: () => (
        <div className="flex w-full max-w-xs flex-col rounded-surface border p-1">
          {FILES.map((file) => (
            <ContextMenu key={file}>
              <ContextMenuTrigger className="flex items-center gap-2 rounded-item px-2 py-1.5 text-sm hover:bg-surface-sunken data-popup-open:bg-surface-sunken">
                <FileText className="size-4 text-ink-muted" /> {file}
              </ContextMenuTrigger>
              <ContextMenuContent>
                <MenuItem icon={<FolderOpen />} onClick={() => toast(`Opened ${file}`)}>
                  Open
                </MenuItem>
                <MenuItem icon={<Pencil />} shortcut="enter">
                  Rename
                </MenuItem>
                <MenuItem icon={<Copy />} shortcut="mod+c" onClick={() => toast("Copied")}>
                  Copy
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={<Trash2 />} tone="danger" onClick={() => toast(`Moved ${file} to the trash`)}>
                  Move to trash
                </MenuItem>
              </ContextMenuContent>
            </ContextMenu>
          ))}
        </div>
      ),
    },
  ],
});
