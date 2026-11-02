import { Switch as BaseSwitch } from "@base-ui/react/switch";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

type SwitchProps = Omit<ComponentProps<typeof BaseSwitch.Root>, "children"> & {
  size?: "sm" | "md";
  /** Optional inline label, placed before the switch like a settings row. */
  children?: ReactNode;
};

export function Switch({ className, size = "md", children, ...props }: SwitchProps) {
  const control = (
    <BaseSwitch.Root
      data-slot="switch"
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-full bg-ink/20 p-0.5 transition-colors data-checked:bg-accent data-disabled:cursor-not-allowed data-disabled:opacity-50",
        size === "sm" ? "h-4 w-7" : "h-5 w-9 glass:h-6 glass:w-11",
        "glass:bg-ink/15 glass:shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)] minimal:bg-transparent minimal:ring-1 minimal:ring-line minimal:data-checked:ring-accent",
        !children && className,
      )}
      {...props}
    >
      <BaseSwitch.Thumb
        className={cn(
          "rounded-full bg-white shadow-sm transition-transform duration-150 ease-out glass:duration-300 glass:shadow-[0_2px_6px_rgb(0_0_0/0.22)] minimal:bg-ink-muted minimal:shadow-none minimal:data-checked:bg-accent-ink",
          size === "sm"
            ? "size-3 data-checked:translate-x-3"
            : "size-4 data-checked:translate-x-4 glass:size-5 glass:data-checked:translate-x-5",
        )}
      />
    </BaseSwitch.Root>
  );
  if (!children) return control;
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the Base UI root inside is the control
    <label
      className={cn(
        "flex items-center justify-between gap-4 text-sm select-none has-data-disabled:opacity-50",
        className,
      )}
    >
      {children}
      {control}
    </label>
  );
}
