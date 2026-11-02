import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import { toast } from "./toast";

const wait = (ms: number, fail = false) =>
  new Promise<number>((resolve, reject) =>
    setTimeout(() => (fail ? reject(new Error("Disk full")) : resolve(3)), ms),
  );

export default defineDemo({
  name: "Toast",
  description:
    "Brief notices that stack in the corner. Call `toast()` from anywhere, even outside React. Hover the stack to expand it; F6 jumps to it from the keyboard.",
  category: "Feedback",
  examples: [
    {
      title: "Tones",
      render: () => (
        <>
          <Button variant="secondary" onClick={() => toast("Settings saved")}>
            Plain
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.success("Export finished", { description: "3 files in Downloads" })}
          >
            Success
          </Button>
          <Button variant="secondary" onClick={() => toast.warning("Running low on disk space")}>
            Warning
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.error("Couldn't reach the backend", { description: "Retrying in 5s" })}
          >
            Error
          </Button>
        </>
      ),
    },
    {
      title: "Action and promise",
      render: () => (
        <>
          <Button
            variant="secondary"
            onClick={() =>
              toast("Note moved to trash", {
                action: { label: "Undo", onClick: () => toast.success("Restored") },
              })
            }
          >
            With undo
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.promise(wait(1500), {
                loading: "Exporting…",
                success: (n) => `Exported ${n} files`,
                error: "Export failed",
              })
            }
          >
            Promise
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.promise(wait(1500, true), {
                loading: "Exporting…",
                success: "Exported",
                error: (e) => `Export failed: ${(e as Error).message}`,
              })
            }
          >
            Failing promise
          </Button>
        </>
      ),
    },
  ],
});
