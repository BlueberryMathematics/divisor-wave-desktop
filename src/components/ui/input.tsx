import { Field as BaseField } from "@base-ui/react/field";
import { Input as BaseInput } from "@base-ui/react/input";
import { mergeProps } from "@base-ui/react/merge-props";
import type { VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { fieldStyles } from "./styles";

type InputProps = Omit<ComponentProps<typeof BaseInput>, "size"> & VariantProps<typeof fieldStyles>;

/** Works standalone or inside <Field>, where it picks up the label, description and validity. */
export function Input({ className, size, ...props }: InputProps) {
  return <BaseInput data-slot="input" className={cn(fieldStyles({ size }), className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  // Field.Control renders an <input>; render a <textarea> with its wiring (ids, validity) merged in.
  return (
    <BaseField.Control
      render={(base) => (
        <textarea
          {...mergeProps<"textarea">(base as ComponentProps<"textarea">, props)}
          data-slot="textarea"
          className={cn(
            fieldStyles(),
            "h-auto min-h-24 rounded-area py-2 leading-relaxed glass:px-4 glass:py-3 minimal:border minimal:px-3 minimal:rounded-area",
            className,
          )}
        />
      )}
    />
  );
}
