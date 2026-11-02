import { defineDemo } from "../gallery/types";
import { Plan } from "./plan";

export default defineDemo({
  name: "Plan",
  description:
    "The agent's to-do list for a task, checked off as it works, with what's running now and what failed.",
  category: "Agent",
  examples: [
    {
      title: "In progress",
      wide: true,
      render: () => (
        <Plan
          title="Add dark mode"
          className="w-full"
          steps={[
            {
              id: "1",
              title: "Find where colors are defined",
              status: "done",
              detail: "src/theme/theme.css",
            },
            { id: "2", title: "Add a dark token set", status: "done" },
            { id: "3", title: "Add a toggle to Settings", status: "active" },
            { id: "4", title: "Migrate hard-coded colors", status: "pending" },
            { id: "5", title: "Screenshot both modes", status: "pending" },
          ]}
        />
      ),
    },
    {
      title: "With a failure",
      render: () => (
        <Plan
          className="w-full"
          steps={[
            { id: "1", title: "Install dependencies", status: "done" },
            { id: "2", title: "Run the tests", status: "failed", detail: "2 failing in db.test.ts" },
            { id: "3", title: "Publish", status: "skipped" },
          ]}
        />
      ),
    },
  ],
});
