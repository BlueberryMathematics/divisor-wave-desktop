import { defineDemo } from "../gallery/types";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "./card";

export default defineDemo({
  name: "Card",
  description:
    "A raised surface that groups related content. Compose the header, title, description and body parts.",
  category: "Layout",
  examples: [
    {
      title: "Header with actions",
      render: () => (
        <Card className="w-full max-w-md">
          <CardHeader>
            <div>
              <CardTitle>Storage</CardTitle>
              <CardDescription>Where this app keeps local data.</CardDescription>
            </div>
            <Badge tone="good">Healthy</Badge>
          </CardHeader>
          <CardBody className="flex justify-end gap-2">
            <Button variant="secondary" size="sm">
              Open folder
            </Button>
            <Button size="sm">Clean up</Button>
          </CardBody>
        </Card>
      ),
    },
    {
      title: "Stat",
      render: () => (
        <Card className="w-44 p-4">
          <div className="text-xs text-ink-muted">Memory</div>
          <div className="mt-1 font-mono text-lg">32 GB</div>
        </Card>
      ),
    },
  ],
});
