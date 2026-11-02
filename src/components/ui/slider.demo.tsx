import { useState } from "react";
import { defineDemo } from "../gallery/types";
import { Field, FieldLabel } from "./field";
import { Slider } from "./slider";

function Volume() {
  const [value, setValue] = useState(40);
  return (
    <Field className="w-full max-w-xs">
      <div className="flex justify-between">
        <FieldLabel>Volume</FieldLabel>
        <span className="font-mono text-xs text-ink-muted">{value}%</span>
      </div>
      <Slider value={value} onValueChange={(v) => setValue(v as number)} />
    </Field>
  );
}

function PriceRange() {
  const [range, setRange] = useState([20, 80]);
  return (
    <Field className="w-full max-w-xs">
      <div className="flex justify-between">
        <FieldLabel>Price</FieldLabel>
        <span className="font-mono text-xs text-ink-muted">
          ${range[0]} – ${range[1]}
        </span>
      </div>
      <Slider
        value={range}
        onValueChange={(v) => setRange(v as number[])}
        thumbLabels={["Minimum", "Maximum"]}
      />
    </Field>
  );
}

export default defineDemo({
  name: "Slider",
  description: "Pick a number, or a range with an array value. Arrow keys step it; Shift+arrow jumps by 10.",
  category: "Inputs",
  examples: [
    { title: "Single value", render: () => <Volume /> },
    { title: "Range", render: () => <PriceRange /> },
    {
      title: "Stepped and disabled",
      render: () => (
        <div className="flex w-full max-w-xs flex-col gap-4">
          <Slider defaultValue={50} step={25} aria-label="Stepped" />
          <Slider defaultValue={30} disabled aria-label="Disabled" />
        </div>
      ),
    },
  ],
});
