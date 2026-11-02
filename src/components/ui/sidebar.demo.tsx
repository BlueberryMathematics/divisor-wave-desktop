import { useState } from "react";
import { Archive, Inbox, Send, Star, Trash2 } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Sidebar, SidebarContent, SidebarGroup, SidebarHeader, SidebarItem } from "./sidebar";
import { Switch } from "./switch";

function MailSidebar() {
  const [active, setActive] = useState("inbox");
  const [collapsed, setCollapsed] = useState(false);
  const item = (id: string, label: string, icon: React.ReactNode, badge?: number) => (
    <SidebarItem
      icon={icon}
      label={label}
      badge={badge}
      active={active === id}
      onClick={() => setActive(id)}
    />
  );
  return (
    <div className="flex w-full flex-col gap-3">
      <Switch checked={collapsed} onCheckedChange={setCollapsed} className="w-40">
        Collapsed
      </Switch>
      <div className="h-72 overflow-hidden rounded-surface border">
        <Sidebar collapsed={collapsed} className="border-r">
          <SidebarHeader className="text-sm font-semibold">{collapsed ? "M" : "Mail"}</SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              {item("inbox", "Inbox", <Inbox />, 12)}
              {item("starred", "Starred", <Star />)}
              {item("sent", "Sent", <Send />)}
            </SidebarGroup>
            <SidebarGroup label="More">
              {item("archive", "Archive", <Archive />)}
              {item("trash", "Trash", <Trash2 />)}
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
      </div>
    </div>
  );
}

export default defineDemo({
  name: "Sidebar",
  description:
    "App navigation with groups, badges and a collapsed icon-only mode (labels move into tooltips). Render items as router links with `render`; the app's own sidebar is built from this.",
  category: "Navigation",
  examples: [{ title: "Groups, badges, collapse", render: () => <MailSidebar /> }],
});
