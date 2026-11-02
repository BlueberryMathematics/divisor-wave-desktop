import { AlertDialog as BaseAlertDialog } from "@base-ui/react/alert-dialog";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { backdropStyles, modalStyles } from "./styles";

/**
 * A dialog that demands a decision: clicking outside doesn't dismiss it. Use it for destructive
 * or irreversible actions; use Dialog for everything else.
 */
export const AlertDialog = BaseAlertDialog.Root;
export const AlertDialogTrigger = BaseAlertDialog.Trigger;
/** Wrap your cancel/confirm buttons: `<AlertDialogClose render={<Button variant="secondary" />}>Cancel</AlertDialogClose>`. */
export const AlertDialogClose = BaseAlertDialog.Close;

export function AlertDialogContent({ className, ...props }: ComponentProps<typeof BaseAlertDialog.Popup>) {
  return (
    <BaseAlertDialog.Portal>
      <BaseAlertDialog.Backdrop className={backdropStyles} />
      <BaseAlertDialog.Popup
        data-slot="alert-dialog"
        className={cn(modalStyles, "max-w-md gap-2 p-5", className)}
        {...props}
      />
    </BaseAlertDialog.Portal>
  );
}

export function AlertDialogTitle({ className, ...props }: ComponentProps<typeof BaseAlertDialog.Title>) {
  return <BaseAlertDialog.Title className={cn("text-base font-semibold", className)} {...props} />;
}

export function AlertDialogDescription({
  className,
  ...props
}: ComponentProps<typeof BaseAlertDialog.Description>) {
  return <BaseAlertDialog.Description className={cn("text-sm text-ink-muted", className)} {...props} />;
}

export function AlertDialogFooter({ className, ...props }: ComponentProps<"footer">) {
  return <footer className={cn("mt-3 flex justify-end gap-2", className)} {...props} />;
}
