import { defineDemo } from "../gallery/types";
import { Field, FieldLabel } from "./field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
} from "./select";

const MODELS = [
  { label: "Fast", value: "fast" },
  { label: "Balanced", value: "balanced" },
  { label: "Thorough", value: "thorough" },
];

const REGIONS = {
  "us-east": "US East",
  "us-west": "US West",
  "eu-central": "EU Central",
  "ap-south": "Asia Pacific South",
};

export default defineDemo({
  name: "Select",
  description:
    "Pick one value from a list, with type-ahead and keyboard support. Pass `items` so the trigger shows the selected label.",
  category: "Inputs",
  examples: [
    {
      title: "In a field",
      render: () => (
        <Field className="w-56">
          <FieldLabel>Mode</FieldLabel>
          <Select items={MODELS} defaultValue="balanced">
            <SelectTrigger />
            <SelectContent>
              {MODELS.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ),
    },
    {
      title: "Groups and placeholder",
      render: () => (
        <Select items={REGIONS}>
          <SelectTrigger placeholder="Choose a region" className="w-56" aria-label="Region" />
          <SelectContent>
            <SelectGroup>
              <SelectGroupLabel>Americas</SelectGroupLabel>
              <SelectItem value="us-east">US East</SelectItem>
              <SelectItem value="us-west">US West</SelectItem>
            </SelectGroup>
            <SelectSeparator />
            <SelectGroup>
              <SelectGroupLabel>Rest of world</SelectGroupLabel>
              <SelectItem value="eu-central">EU Central</SelectItem>
              <SelectItem value="ap-south" disabled>
                Asia Pacific South
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      ),
    },
    {
      title: "Disabled",
      render: () => (
        <Select items={MODELS} defaultValue="fast" disabled>
          <SelectTrigger className="w-56" aria-label="Mode" />
          <SelectContent>
            <SelectItem value="fast">Fast</SelectItem>
          </SelectContent>
        </Select>
      ),
    },
  ],
});
