import { FolderPlus, SearchX } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import { EmptyState } from "./empty-state";

export default defineDemo({
  name: "EmptyState",
  description:
    "What an empty list shows: what goes here and the one action that fills it. Never just “No data”.",
  category: "Feedback",
  examples: [
    {
      title: "First run",
      render: () => (
        <EmptyState
          className="w-full"
          icon={<FolderPlus />}
          title="No projects yet"
          description="Projects group your notes and jobs. Create one to get started."
          action={<Button>New project</Button>}
        />
      ),
    },
    {
      title: "No results",
      render: () => (
        <EmptyState
          className="w-full"
          icon={<SearchX />}
          title="Nothing matches “quartly”"
          description="Check the spelling or clear the filter."
          action={<Button variant="secondary">Clear filter</Button>}
        />
      ),
    },
  ],
});
