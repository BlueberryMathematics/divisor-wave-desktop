import { useEffect, useState } from "react";
import { defineDemo } from "../gallery/types";
import { Progress } from "./progress";

function Animated() {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setValue((v) => (v >= 100 ? 0 : v + 5)), 200);
    return () => clearInterval(t);
  }, []);
  return <Progress value={value} className="max-w-sm" />;
}

export default defineDemo({
  name: "Progress",
  description: "Determinate progress from 0 to 100. Values outside the range are clamped.",
  category: "Feedback",
  examples: [
    {
      title: "Values",
      render: () => (
        <div className="flex w-full max-w-sm flex-col gap-3">
          <Progress value={10} />
          <Progress value={55} />
          <Progress value={100} />
        </div>
      ),
    },
    { title: "Live", render: () => <Animated /> },
  ],
});
