import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const spinnerStyles = cva("animate-spin text-current", {
  variants: { size: { sm: "size-3.5", md: "size-5", lg: "size-8" } },
  defaultVariants: { size: "md" },
});

export function Spinner({
  size,
  className,
  label = "Loading",
}: VariantProps<typeof spinnerStyles> & { className?: string; label?: string }) {
  return (
    <span role="status" data-slot="spinner" className={cn("inline-flex", className)}>
      <svg viewBox="0 0 24 24" fill="none" className={spinnerStyles({ size })} aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
