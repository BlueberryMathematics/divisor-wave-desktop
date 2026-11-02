import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import { Callout } from "./callout";

export default defineDemo({
  name: "Callout",
  description: "A note inside content: a tip, a warning, an error with the way out next to it.",
  category: "Content",
  examples: [
    {
      title: "Tones",
      wide: true,
      render: () => (
        <div className="grid w-full gap-3 sm:grid-cols-2">
          <Callout title="Tip">Shift+Enter adds a new line without sending.</Callout>
          <Callout tone="good" title="Model loaded">
            Ready in 3.2s, using 5.1 GB.
          </Callout>
          <Callout tone="warn" title="Context almost full">
            Older messages will be summarized soon.
          </Callout>
          <Callout
            tone="bad"
            title="Couldn't reach the server"
            action={
              <Button size="sm" variant="secondary">
                Try again
              </Button>
            }
          >
            The backend stopped responding after 30 seconds.
          </Callout>
        </div>
      ),
    },
  ],
});
