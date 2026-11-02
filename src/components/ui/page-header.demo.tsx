import { Download, Plus } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Badge } from "./badge";
import { Button } from "./button";
import { PageHeader } from "./page-header";

export default defineDemo({
  name: "PageHeader",
  description:
    "The title block at the top of a page: an optional eyebrow, the title, a description and actions on the right.",
  category: "Layout",
  examples: [
    {
      title: "With actions",
      wide: true,
      render: () => (
        <PageHeader
          className="w-full"
          title="Projects"
          description="Everything you've created on this device."
          actions={
            <>
              <Button variant="secondary">
                <Download /> Export
              </Button>
              <Button>
                <Plus /> New project
              </Button>
            </>
          }
        />
      ),
    },
    {
      title: "With an eyebrow",
      wide: true,
      render: () => (
        <PageHeader
          className="w-full"
          eyebrow={
            <span className="flex items-center gap-2">
              Projects / Quarterly report <Badge tone="good">Synced</Badge>
            </span>
          }
          title="Quarterly report"
        />
      ),
    },
  ],
});
