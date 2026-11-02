import { Field as BaseField } from "@base-ui/react/field";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Wires a label, control, hint and error together (ids, aria-describedby, validity). Put an
 * Input, Textarea, Select, Checkbox, Switch or Slider inside it. Validates on blur by default
 * (Base UI's default is on submit, which suits web forms more than desktop settings).
 */
export function Field({
  className,
  validationMode = "onBlur",
  ...props
}: ComponentProps<typeof BaseField.Root>) {
  return (
    <BaseField.Root
      data-slot="field"
      validationMode={validationMode}
      className={cn("flex flex-col gap-1.5", className)}
      {...props}
    />
  );
}

export function FieldLabel({ className, ...props }: ComponentProps<typeof BaseField.Label>) {
  return (
    <BaseField.Label
      data-slot="field-label"
      className={cn("text-sm font-medium text-ink select-none data-disabled:opacity-50", className)}
      {...props}
    />
  );
}

export function FieldDescription({ className, ...props }: ComponentProps<typeof BaseField.Description>) {
  return (
    <BaseField.Description
      data-slot="field-description"
      className={cn("text-xs text-ink-muted", className)}
      {...props}
    />
  );
}

/** Shows when the control fails validation. `match` narrows it to one ValidityState key. */
export function FieldError({ className, ...props }: ComponentProps<typeof BaseField.Error>) {
  return <BaseField.Error data-slot="field-error" className={cn("text-xs text-bad", className)} {...props} />;
}
