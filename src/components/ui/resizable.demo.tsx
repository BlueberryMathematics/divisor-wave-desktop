import { defineDemo } from "../gallery/types";
import { ResizableGroup, ResizableHandle, ResizablePanel } from "./resizable";

const pane = "flex h-full items-center justify-center text-xs text-ink-muted";

export default defineDemo({
  name: "Resizable",
  description:
    "Panels the user can drag apart, like an editor's file tree or inspector. Numbers are pixels, strings are percentages. Focus a handle and use the arrow keys to resize from the keyboard.",
  category: "Layout",
  status: "beta",
  examples: [
    {
      title: "Three columns, remembered (persistId)",
      wide: true,
      render: () => (
        <div className="h-56 w-full overflow-hidden rounded-surface border">
          <ResizableGroup persistId="gallery-demo-columns">
            <ResizablePanel defaultSize="25%" minSize={120}>
              <div className={pane}>Files</div>
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel>
              <div className={pane}>Editor</div>
            </ResizablePanel>
            <ResizableHandle grip />
            <ResizablePanel defaultSize="25%" minSize={120} collapsible collapsedSize={0}>
              <div className={pane}>Inspector (drag to collapse)</div>
            </ResizablePanel>
          </ResizableGroup>
        </div>
      ),
    },
    {
      title: "Vertical",
      wide: true,
      render: () => (
        <div className="h-56 w-full overflow-hidden rounded-surface border">
          <ResizableGroup orientation="vertical">
            <ResizablePanel defaultSize="65%">
              <div className={pane}>Preview</div>
            </ResizablePanel>
            <ResizableHandle grip />
            <ResizablePanel minSize={48}>
              <div className={pane}>Console</div>
            </ResizablePanel>
          </ResizableGroup>
        </div>
      ),
    },
  ],
});
