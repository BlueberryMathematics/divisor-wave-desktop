import { useState } from "react";
import { Code2, Eye } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { SegmentedControl } from "./segmented-control";

function Views() {
  const [v, setV] = useState<"preview" | "code">("preview");
  return (
    <SegmentedControl
      aria-label="View"
      value={v}
      onValueChange={setV}
      options={[
        {
          value: "preview",
          label: (
            <>
              <Eye /> Preview
            </>
          ),
        },
        {
          value: "code",
          label: (
            <>
              <Code2 /> Code
            </>
          ),
        },
      ]}
    />
  );
}

function Range() {
  const [v, setV] = useState("24h");
  return (
    <SegmentedControl
      aria-label="Time range"
      size="sm"
      value={v}
      onValueChange={setV}
      options={["1h", "24h", "7d", "30d"].map((r) => ({ value: r, label: r }))}
    />
  );
}

export default defineDemo({
  name: "SegmentedControl",
  description: "Pick one of a few options with a sliding thumb: a view mode, a time range.",
  category: "Inputs",
  examples: [
    { title: "With icons", render: () => <Views /> },
    { title: "Small", render: () => <Range /> },
  ],
});
