import { Trash2 } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import { Button } from "./button";
import { toast } from "./toast";

export default defineDemo({
  name: "AlertDialog",
  description:
    "Asks for a decision before something irreversible. Clicking outside does nothing; the user has to pick a button or press Escape.",
  category: "Overlays",
  examples: [
    {
      title: "Destructive confirmation",
      render: () => (
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="danger" />}>
            <Trash2 /> Delete project
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogTitle>Delete “Quarterly report”?</AlertDialogTitle>
            <AlertDialogDescription>
              Its notes and job history go with it. This can't be undone.
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="secondary" />}>Cancel</AlertDialogClose>
              <AlertDialogClose render={<Button variant="danger" />} onClick={() => toast("Project deleted")}>
                Delete
              </AlertDialogClose>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ),
    },
  ],
});
