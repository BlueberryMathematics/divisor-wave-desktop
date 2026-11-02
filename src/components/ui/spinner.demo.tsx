import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import { Spinner } from "./spinner";

export default defineDemo({
  name: "Spinner",
  description: "Indeterminate loading. Use Progress when you know how far along it is.",
  category: "Feedback",
  examples: [
    {
      title: "Sizes",
      render: () => (
        <>
          <Spinner size="sm" />
          <Spinner />
          <Spinner size="lg" className="text-accent" />
        </>
      ),
    },
    {
      title: "In a button",
      render: () => (
        <Button disabled>
          <Spinner size="sm" label="Saving" /> Saving…
        </Button>
      ),
    },
  ],
});
