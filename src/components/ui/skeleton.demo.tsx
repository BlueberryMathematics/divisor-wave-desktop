import { defineDemo } from "../gallery/types";
import { Skeleton } from "./skeleton";

export default defineDemo({
  name: "Skeleton",
  description: "Placeholder shapes while data loads. Match the size of what's coming so nothing jumps.",
  category: "Feedback",
  examples: [
    {
      title: "List row",
      render: () => (
        <div className="flex w-full max-w-sm items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ),
    },
    {
      title: "Stat card",
      render: () => (
        <div className="flex w-44 flex-col gap-2 rounded-surface border p-4">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-6 w-24" />
        </div>
      ),
    },
  ],
});
