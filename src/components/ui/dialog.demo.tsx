import { useState } from "react";
import { defineDemo } from "../gallery/types";
import { Button } from "./button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
import { Field, FieldLabel } from "./field";
import { Input } from "./input";
import { toast } from "./toast";

const NOTES = Array.from({ length: 24 }, (_, i) => i + 1);

function RenameDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("Quarterly report");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>Rename…</DialogTrigger>
      <DialogContent size="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
            toast.success(`Renamed to “${name}”`);
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>This changes the name everywhere it appears.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field>
              <FieldLabel>Name</FieldLabel>
              <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            </Field>
          </DialogBody>
          <DialogFooter>
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default defineDemo({
  name: "Dialog",
  description:
    "A modal window. Escape or clicking outside closes it, focus stays inside while it's open and goes back to the trigger after.",
  category: "Overlays",
  examples: [
    { title: "Form in a dialog", render: () => <RenameDialog /> },
    {
      title: "Long content scrolls in the body",
      render: () => (
        <Dialog>
          <DialogTrigger render={<Button variant="secondary" />}>Release notes</DialogTrigger>
          <DialogContent size="lg">
            <DialogHeader>
              <DialogTitle>What's new in 0.2</DialogTitle>
            </DialogHeader>
            <DialogBody className="flex flex-col gap-3 text-sm text-ink-muted">
              {NOTES.map((n) => (
                <p key={n}>
                  {n}. Faster startup, a cleaner settings page and fewer surprises when the backend restarts.
                </p>
              ))}
            </DialogBody>
            <DialogFooter>
              <DialogClose render={<Button />}>Got it</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ),
    },
  ],
});
