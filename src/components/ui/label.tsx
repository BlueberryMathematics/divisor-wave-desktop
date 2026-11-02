import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Label({
  className,
  children,
  required,
  ...props
}: ComponentProps<"label"> & { required?: boolean }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: callers pass htmlFor or wrap the control
    <label data-slot="label" className={cn("text-sm font-medium text-ink select-none", className)} {...props}>
      {children}
      {required && (
        <span className="ml-0.5 text-bad" aria-hidden>
          *
        </span>
      )}
    </label>
  );
}
