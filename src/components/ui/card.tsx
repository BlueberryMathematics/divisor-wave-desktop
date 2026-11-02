import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      data-slot="card"
      className={cn(
        "rounded-surface border bg-surface-raised shadow-surface",
        // Glass: a frosted widget. Minimal: no box at all, a hairline above the section.
        "glass:material glass:border-rim",
        "minimal:rounded-none minimal:border-0 minimal:border-t minimal:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<"header">) {
  return (
    <header
      className={cn("flex items-start justify-between gap-4 p-5 pb-3 minimal:px-0 minimal:pt-4", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("text-sm font-semibold glass:text-[15px]", className)} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-sm text-ink-muted", className)} {...props} />;
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-5 pt-0 minimal:px-0", className)} {...props} />;
}
