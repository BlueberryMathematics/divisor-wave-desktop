import { defineDemo } from "../gallery/types";
import { UsageStats } from "./usage-stats";

export default defineDemo({
  name: "UsageStats",
  description:
    "A quiet speed and size line under an answer; hover for prompt, answer, first-token and total time.",
  category: "Models",
  examples: [
    {
      title: "Under an answer",
      render: () => (
        <UsageStats
          tokensPerSecond={42.7}
          outputTokens={812}
          inputTokens={3_420}
          timeToFirstTokenMs={380}
          durationMs={19_400}
        />
      ),
    },
  ],
});
