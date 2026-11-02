import { defineDemo } from "../gallery/types";
import { ContinueBar, TurnError, TurnStopped, TypingIndicator } from "./turn-status";

export default defineDemo({
  name: "Turn states",
  description:
    "What a turn shows besides its answer: waiting for the first token, stopped, failed with a retry, cut off with a continue.",
  category: "Messages",
  examples: [
    { title: "Waiting for the first token", render: () => <TypingIndicator /> },
    { title: "Stopped by the user", render: () => <TurnStopped /> },
    {
      title: "Failed",
      render: () => <TurnError onRetry={() => {}}>The model ran out of memory while loading.</TurnError>,
    },
    {
      title: "Cut off",
      render: () => (
        <div className="w-full">
          <ContinueBar onContinue={() => {}} />
        </div>
      ),
    },
  ],
});
