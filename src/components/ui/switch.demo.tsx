import { defineDemo } from "../gallery/types";
import { Separator } from "./separator";
import { Switch } from "./switch";

export default defineDemo({
  name: "Switch",
  description: "An instant on/off setting. Use a Checkbox instead when the change waits for a Save button.",
  category: "Inputs",
  examples: [
    {
      title: "Settings rows",
      render: () => (
        <div className="flex w-full max-w-xs flex-col gap-3">
          <Switch defaultChecked>Launch at login</Switch>
          <Separator />
          <Switch>Send crash reports</Switch>
          <Separator />
          <Switch disabled>Beta updates</Switch>
        </div>
      ),
    },
    {
      title: "Sizes",
      render: () => (
        <>
          <Switch size="sm" defaultChecked aria-label="Small" />
          <Switch defaultChecked aria-label="Medium" />
        </>
      ),
    },
  ],
});
