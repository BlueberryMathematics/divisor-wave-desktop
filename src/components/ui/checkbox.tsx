import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import type { ComponentProps, ReactNode } from "react";
import { Check, Minus } from "@/components/icons";
import { cn } from "@/lib/utils";

type CheckboxProps = Omit<ComponentProps<typeof BaseCheckbox.Root>, "children"> & {
  /** Optional inline label; clicking it toggles the box. */
  children?: ReactNode;
};

export function Checkbox({ className, children, ...props }: CheckboxProps) {
  const box = (
    <BaseCheckbox.Root
      data-slot="checkbox"
      className={cn(
        "group flex size-4 shrink-0 items-center justify-center rounded-check border border-ink-muted/50 bg-surface text-accent-ink transition-colors data-checked:border-accent data-checked:bg-accent data-indeterminate:border-accent data-indeterminate:bg-accent data-disabled:cursor-not-allowed data-disabled:opacity-50 data-invalid:border-bad",
        "glass:size-[18px] glass:border-ink/25 glass:bg-ink/5 minimal:size-3.5",
        !children && className,
      )}
      {...props}
    >
      <BaseCheckbox.Indicator className="flex data-unchecked:hidden">
        <Check className="size-3 group-data-indeterminate:hidden" strokeWidth={3} />
        <Minus className="hidden size-3 group-data-indeterminate:block" strokeWidth={3} />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
  if (!children) return box;
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the Base UI root inside is the control
    <label
      className={cn("flex items-center gap-2 text-sm select-none has-data-disabled:opacity-50", className)}
    >
      {box}
      {children}
    </label>
  );
}
