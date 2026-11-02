import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A placeholder block while content loads. Size it with className to match what it stands in for. */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-pulse rounded-item bg-ink/8", className)}
      {...props}
    />
  );
}
