import { useEffect, useState } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** A labelled number input that keeps what you type until it parses, then reports the number. */
export function NumberField({
  label,
  value,
  onChange,
  step,
  placeholder,
  className,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  step?: number;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => {
    setText((t) => (Number(t) === value && t !== "" ? t : value === null ? "" : String(value)));
  }, [value]);

  return (
    <Field className={className}>
      <FieldLabel>{label}</FieldLabel>
      <Input
        size="sm"
        inputMode="decimal"
        step={step}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          if (t.trim() === "") onChange(null);
          else if (Number.isFinite(Number(t))) onChange(Number(t));
        }}
      />
    </Field>
  );
}
