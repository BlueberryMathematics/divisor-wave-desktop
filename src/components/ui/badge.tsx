import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  [
    "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
    "classic:rounded-md classic:ring-1 classic:ring-current/15 classic:ring-inset",
    "glass:ring-1 glass:ring-rim glass:ring-inset",
    // Minimal: a colored dot and the word, no pill.
    "minimal:bg-transparent minimal:px-0 minimal:font-normal minimal:before:size-1.5 minimal:before:rounded-full minimal:before:bg-current minimal:has-[>span,>svg]:before:hidden",
  ],
  {
    variants: {
      tone: {
        neutral: "bg-surface-sunken text-ink-muted",
        good: "bg-good/15 text-good",
        warn: "bg-warn/20 text-warn",
        bad: "bg-bad/15 text-bad",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
