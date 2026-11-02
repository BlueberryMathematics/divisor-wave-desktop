import { Bug, Sparkles } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Suggestions } from "./suggestions";

export default defineDemo({
  name: "Suggestions",
  description: "Starter prompts for an empty conversation, or follow-ups after an answer.",
  category: "Prompt",
  examples: [
    {
      title: "Follow-ups",
      wide: true,
      render: () => (
        <Suggestions
          columns={1}
          onSelect={() => {}}
          items={[
            { title: "Add a test for the empty case", icon: <Bug /> },
            { title: "Make it work offline too", icon: <Sparkles /> },
          ]}
        />
      ),
    },
  ],
});
