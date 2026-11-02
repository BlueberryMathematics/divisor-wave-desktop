import { Radio as BaseRadio } from "@base-ui/react/radio";
import { RadioGroup as BaseRadioGroup } from "@base-ui/react/radio-group";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function RadioGroup({ className, ...props }: ComponentProps<typeof BaseRadioGroup>) {
  return (
    <BaseRadioGroup data-slot="radio-group" className={cn("flex flex-col gap-2", className)} {...props} />
  );
}

type RadioProps = Omit<ComponentProps<typeof BaseRadio.Root>, "children"> & { children?: ReactNode };

export function Radio({ className, children, ...props }: RadioProps) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the Base UI root inside is the control
    <label
      className={cn("flex items-center gap-2 text-sm select-none has-data-disabled:opacity-50", className)}
    >
      <BaseRadio.Root
        data-slot="radio"
        className="flex size-4 shrink-0 items-center justify-center rounded-full border border-ink-muted/50 bg-surface transition-colors data-checked:border-accent data-checked:bg-accent data-disabled:cursor-not-allowed"
        {...props}
      >
        <BaseRadio.Indicator className="size-1.5 rounded-full bg-accent-ink data-unchecked:hidden" />
      </BaseRadio.Root>
      {children}
    </label>
  );
}
