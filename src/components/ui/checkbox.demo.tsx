import { useState } from "react";
import { defineDemo } from "../gallery/types";
import { Checkbox } from "./checkbox";

const ITEMS = ["Notes", "Jobs", "Settings"];

function SelectAll() {
  const [checked, setChecked] = useState<string[]>(["Notes"]);
  const all = checked.length === ITEMS.length;
  return (
    <div className="flex flex-col gap-2">
      <Checkbox
        checked={all}
        indeterminate={checked.length > 0 && !all}
        onCheckedChange={(on) => setChecked(on ? ITEMS : [])}
      >
        Sync everything
      </Checkbox>
      <div className="ml-6 flex flex-col gap-2">
        {ITEMS.map((item) => (
          <Checkbox
            key={item}
            checked={checked.includes(item)}
            onCheckedChange={(on) => setChecked((c) => (on ? [...c, item] : c.filter((x) => x !== item)))}
          >
            {item}
          </Checkbox>
        ))}
      </div>
    </div>
  );
}

export default defineDemo({
  name: "Checkbox",
  description: "On, off, or indeterminate for a partial selection. Children become a clickable label.",
  category: "Inputs",
  examples: [
    {
      title: "States",
      render: () => (
        <div className="flex flex-col gap-2">
          <Checkbox>Unchecked</Checkbox>
          <Checkbox defaultChecked>Checked</Checkbox>
          <Checkbox indeterminate>Indeterminate</Checkbox>
          <Checkbox disabled>Disabled</Checkbox>
        </div>
      ),
    },
    { title: "Select all", render: () => <SelectAll /> },
  ],
});
