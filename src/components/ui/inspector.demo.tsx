import { defineDemo } from "../gallery/types";
import { InspectorFacts, InspectorSection } from "./inspector";

export default defineDemo({
  name: "Inspector",
  description:
    "The app shell's right-hand panel. A page fills it with <Inspector> (Notes does); it hides on pages without one, and ⌥⌘I or Ctrl+Alt+B toggles it. Inside, InspectorSection and InspectorFacts lay out details.",
  category: "Layout",
  examples: [
    {
      title: "Sections and facts",
      render: () => (
        <div className="flex w-64 flex-col gap-5 rounded-surface border bg-surface-sunken p-4">
          <InspectorSection title="This note">
            <InspectorFacts
              items={[
                ["Words", 312],
                ["Characters", 1_874],
                ["Pinned", "Yes"],
              ]}
            />
          </InspectorSection>
        </div>
      ),
    },
  ],
});
