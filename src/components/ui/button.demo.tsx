import { Plus, Trash2 } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Button } from "./button";

export default defineDemo({
  name: "Button",
  description: "Triggers an action. Defaults to type=button so it never submits a form by accident.",
  category: "Inputs",
  examples: [
    {
      title: "Variants",
      render: () => (
        <>
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
        </>
      ),
    },
    {
      title: "Sizes and icons",
      render: () => (
        <>
          <Button size="sm">
            <Plus /> Small
          </Button>
          <Button>
            <Plus /> Medium
          </Button>
          <Button variant="secondary" size="icon" aria-label="Delete">
            <Trash2 />
          </Button>
        </>
      ),
    },
    {
      title: "Disabled",
      render: () => (
        <>
          <Button disabled>Primary</Button>
          <Button variant="secondary" disabled>
            Secondary
          </Button>
        </>
      ),
    },
  ],
});
