import type { ReactNode } from "react";
import { Check, Minus, X } from "@/components/icons";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type StepStatus = "pending" | "active" | "done" | "failed" | "skipped";

export interface PlanStep {
  id: string;
  title: ReactNode;
  status: StepStatus;
  /** A line under the title: the file it touched, why it failed. */
  detail?: ReactNode;
}

/** The agent's to-do list for a task, checked off as it goes. */
export function Plan({
  title = "Plan",
  steps,
  className,
}: {
  title?: ReactNode;
  steps: PlanStep[];
  className?: string;
}) {
  const done = steps.filter((s) => s.status === "done" || s.status === "skipped").length;
  return (
    <section
      data-slot="plan"
      className={cn(
        "flex flex-col gap-3 rounded-surface border bg-surface-raised p-4",
        "glass:border-rim glass:bg-ink/4",
        "minimal:rounded-none minimal:border-0 minimal:bg-transparent minimal:p-0",
        className,
      )}
    >
      <header className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{title}</h3>
        <span className="text-xs text-ink-muted tabular-nums">
          {done} of {steps.length}
        </span>
      </header>
      <Progress value={(done / Math.max(steps.length, 1)) * 100} className="h-1" />
      <ol className="flex flex-col">
        {steps.map((step, i) => (
          <li key={step.id} data-status={step.status} className="group relative flex gap-3 pb-3 last:pb-0">
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className="absolute top-6 bottom-0 left-[9.5px] w-px bg-line group-data-[status=done]:bg-accent/40"
              />
            )}
            <StepIcon status={step.status} />
            <div className="flex min-w-0 flex-col pt-px">
              <span
                className={cn(
                  "text-sm",
                  step.status === "active" && "font-medium text-ink",
                  step.status === "pending" && "text-ink-muted",
                  (step.status === "done" || step.status === "skipped") && "text-ink-muted",
                  step.status === "skipped" && "line-through",
                  step.status === "failed" && "text-bad",
                )}
              >
                {step.title}
              </span>
              {step.detail && <span className="text-xs text-ink-muted">{step.detail}</span>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StepIcon({ status }: { status: StepStatus }) {
  const base = "relative z-10 flex size-5 shrink-0 items-center justify-center rounded-full [&_svg]:size-3";
  switch (status) {
    case "done":
      return (
        <span className={cn(base, "bg-accent text-accent-ink")}>
          <Check strokeWidth={3} />
        </span>
      );
    case "active":
      return (
        <span className={cn(base, "bg-surface-raised text-accent ring-1 ring-accent/40")}>
          <Spinner size="sm" label="In progress" />
        </span>
      );
    case "failed":
      return (
        <span className={cn(base, "bg-bad text-white")}>
          <X strokeWidth={3} />
        </span>
      );
    case "skipped":
      return (
        <span className={cn(base, "bg-surface-sunken text-ink-muted")}>
          <Minus strokeWidth={3} />
        </span>
      );
    default:
      return <span className={cn(base, "bg-surface-raised ring-1 ring-line ring-inset")} />;
  }
}
