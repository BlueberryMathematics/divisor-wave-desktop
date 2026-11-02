import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "@/components/icons";
import { cn } from "@/lib/utils";

const calloutVariants = cva(
  [
    "flex gap-3 rounded-surface border p-3.5 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
    "glass:border-rim",
    // Minimal: a colored rule on the left, no fill.
    "minimal:rounded-none minimal:border-0 minimal:border-l-2 minimal:border-current minimal:bg-transparent minimal:py-1",
  ],
  {
    variants: {
      tone: {
        info: "bg-accent/8 text-accent [--tone:var(--accent)]",
        good: "bg-good/10 text-good",
        warn: "bg-warn/12 text-warn",
        bad: "bg-bad/10 text-bad",
      },
    },
    defaultVariants: { tone: "info" },
  },
);

const ICONS = { info: Info, good: CheckCircle2, warn: AlertTriangle, bad: XCircle };

/** A note inside content: a warning, a tip, an error with a way out. */
export function Callout({
  tone = "info",
  title,
  children,
  action,
  className,
}: VariantProps<typeof calloutVariants> & {
  title?: ReactNode;
  children?: ReactNode;
  /** A button or link, placed after the text. */
  action?: ReactNode;
  className?: string;
}) {
  const Icon = ICONS[tone ?? "info"];
  return (
    <div
      data-slot="callout"
      role={tone === "bad" ? "alert" : undefined}
      className={cn(calloutVariants({ tone }), className)}
    >
      <Icon />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className="text-ink-muted">{children}</div>}
        {action && <div className="mt-1.5">{action}</div>}
      </div>
    </div>
  );
}
