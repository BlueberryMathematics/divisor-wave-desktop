import { useState } from "react";
import { Copy, Download, MoreHorizontal, Pencil, Share2, Trash2 } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  MenuCheckboxItem,
  MenuGroup,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "./dropdown-menu";
import { toast } from "./toast";

function ViewMenu() {
  const [sort, setSort] = useState("name");
  const [hidden, setHidden] = useState(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="secondary" />}>View</DropdownMenuTrigger>
      <DropdownMenuContent>
        <MenuGroup>
          <MenuLabel>Sort by</MenuLabel>
          <MenuRadioGroup value={sort} onValueChange={setSort}>
            <MenuRadioItem value="name">Name</MenuRadioItem>
            <MenuRadioItem value="modified">Date modified</MenuRadioItem>
            <MenuRadioItem value="size">Size</MenuRadioItem>
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator />
        <MenuCheckboxItem checked={hidden} onCheckedChange={setHidden}>
          Show hidden files
        </MenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default defineDemo({
  name: "DropdownMenu",
  description:
    "A list of actions behind a button. Type to jump to an item, arrows to move, Enter to pick. The Menu* items also work in ContextMenu.",
  category: "Overlays",
  examples: [
    {
      title: "Actions, shortcuts, submenu",
      render: () => (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="secondary" size="icon" aria-label="More actions" />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <MenuItem icon={<Pencil />} shortcut="mod+r" onClick={() => toast("Rename")}>
              Rename
            </MenuItem>
            <MenuItem icon={<Copy />} shortcut="mod+d" onClick={() => toast("Duplicated")}>
              Duplicate
            </MenuItem>
            <MenuSub>
              <MenuSubTrigger>
                <Share2 /> Share
              </MenuSubTrigger>
              <MenuSubContent>
                <MenuItem onClick={() => toast("Link copied")}>Copy link</MenuItem>
                <MenuItem icon={<Download />} onClick={() => toast("Exporting…")}>
                  Export as file
                </MenuItem>
              </MenuSubContent>
            </MenuSub>
            <MenuItem disabled>Archive</MenuItem>
            <MenuSeparator />
            <MenuItem
              icon={<Trash2 />}
              tone="danger"
              shortcut="mod+backspace"
              onClick={() => toast("Deleted")}
            >
              Delete
            </MenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
    { title: "Radio and checkbox items", render: () => <ViewMenu /> },
  ],
});
