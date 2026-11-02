import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Text with a light sweeping across it: "something is happening", quieter than a spinner. */
export function Shimmer({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="shimmer" className={cn("shimmer", className)} {...props} />;
}
