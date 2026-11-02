import { Select as BaseSelect } from "@base-ui/react/select";
import type { VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { Check, ChevronsUpDown } from "@/components/icons";
import { cn } from "@/lib/utils";
import { fieldStyles, popupItemStyles, popupStyles } from "./styles";

/**
 * Pass `items` ({ label, value }[] or a value->label record) so the trigger can show the
 * selected label before the list has ever opened.
 */
export const Select = BaseSelect.Root;

type SelectTriggerProps = Omit<ComponentProps<typeof BaseSelect.Trigger>, "children"> &
  VariantProps<typeof fieldStyles> & { placeholder?: string };

export function SelectTrigger({ className, size, placeholder, ...props }: SelectTriggerProps) {
  return (
    <BaseSelect.Trigger
      data-slot="select-trigger"
      className={cn(
        fieldStyles({ size }),
        "flex min-w-40 items-center justify-between gap-2 text-left select-none data-popup-open:outline-2 data-popup-open:outline-offset-0 data-popup-open:outline-accent",
        className,
      )}
      {...props}
    >
      <BaseSelect.Value className="truncate data-placeholder:text-ink-muted/70" placeholder={placeholder} />
      <BaseSelect.Icon className="text-ink-muted">
        <ChevronsUpDown className="size-3.5" />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

export function SelectContent({ className, children, ...props }: ComponentProps<typeof BaseSelect.Popup>) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner className="z-popover outline-none" sideOffset={4} alignItemWithTrigger={false}>
        <BaseSelect.Popup
          data-slot="select-content"
          className={cn(popupStyles, "min-w-[var(--anchor-width)]", className)}
          {...props}
        >
          <BaseSelect.List className="max-h-[min(var(--available-height),20rem)] overflow-y-auto">
            {children}
          </BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

export function SelectItem({ className, children, ...props }: ComponentProps<typeof BaseSelect.Item>) {
  return (
    <BaseSelect.Item data-slot="select-item" className={cn(popupItemStyles, "pr-8", className)} {...props}>
      <span className="flex size-3.5 items-center justify-center">
        <BaseSelect.ItemIndicator>
          <Check className="size-3.5" />
        </BaseSelect.ItemIndicator>
      </span>
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
    </BaseSelect.Item>
  );
}

export function SelectGroup(props: ComponentProps<typeof BaseSelect.Group>) {
  return <BaseSelect.Group data-slot="select-group" {...props} />;
}

export function SelectGroupLabel({ className, ...props }: ComponentProps<typeof BaseSelect.GroupLabel>) {
  return (
    <BaseSelect.GroupLabel
      className={cn("px-2 pt-2 pb-1 text-xs font-medium text-ink-muted select-none", className)}
      {...props}
    />
  );
}

export function SelectSeparator({ className, ...props }: ComponentProps<typeof BaseSelect.Separator>) {
  return <BaseSelect.Separator className={cn("my-1 h-px bg-line", className)} {...props} />;
}
