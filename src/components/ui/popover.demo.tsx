import { Settings2 } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "./popover";
import { Slider } from "./slider";
import { Switch } from "./switch";

export default defineDemo({
  name: "Popover",
  description:
    "A small panel anchored to its trigger, for quick settings or details. It doesn't block the rest of the app.",
  category: "Overlays",
  examples: [
    {
      title: "Quick settings",
      render: () => (
        <Popover>
          <PopoverTrigger render={<Button variant="secondary" />}>
            <Settings2 /> View options
          </PopoverTrigger>
          <PopoverContent>
            <PopoverTitle>View options</PopoverTitle>
            <PopoverDescription>Applies to this list only.</PopoverDescription>
            <div className="mt-4 flex flex-col gap-4">
              <Switch defaultChecked>Show previews</Switch>
              <Switch>Group by date</Switch>
              <div className="flex flex-col gap-2 text-sm">
                Row height
                <Slider defaultValue={40} aria-label="Row height" />
              </div>
            </div>
          </PopoverContent>
        </Popover>
      ),
    },
    {
      title: "Sides",
      render: () => (
        <>
          {(["top", "right", "bottom", "left"] as const).map((side) => (
            <Popover key={side}>
              <PopoverTrigger render={<Button variant="ghost" size="sm" />}>{side}</PopoverTrigger>
              <PopoverContent side={side} className="w-auto px-3 py-2">
                Opens on the {side}.
              </PopoverContent>
            </Popover>
          ))}
        </>
      ),
    },
  ],
});
