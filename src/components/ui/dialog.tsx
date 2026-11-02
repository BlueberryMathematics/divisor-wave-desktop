import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { ComponentProps } from "react";
import { X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { backdropStyles, modalStyles } from "./styles";

/**
 * Modal window. Compose a trigger with your own button: `<DialogTrigger render={<Button />}>Open</DialogTrigger>`.
 * Escape and clicking outside close it; focus is trapped inside and returns to the trigger.
 */
export const Dialog = BaseDialog.Root;
export const DialogTrigger = BaseDialog.Trigger;
export const DialogClose = BaseDialog.Close;

const SIZES = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" } as const;

type DialogContentProps = ComponentProps<typeof BaseDialog.Popup> & {
  size?: keyof typeof SIZES;
  /** Show the × button in the corner. */
  closable?: boolean;
};

export function DialogContent({
  className,
  size = "md",
  closable = true,
  children,
  ...props
}: DialogContentProps) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className={backdropStyles} />
      <BaseDialog.Popup data-slot="dialog" className={cn(modalStyles, SIZES[size], className)} {...props}>
        {children}
        {closable && (
          <BaseDialog.Close
            aria-label="Close"
            className="absolute top-3 right-3 flex size-7 items-center justify-center rounded-control text-ink-muted hover:bg-surface-sunken hover:text-ink glass:top-4 glass:right-4 glass:bg-ink/8 glass:hover:bg-ink/14"
          >
            <X className="size-4" />
          </BaseDialog.Close>
        )}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"header">) {
  return (
    <header
      className={cn("flex flex-col gap-1 p-5 pr-12 pb-3 glass:px-7 glass:pt-7", className)}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof BaseDialog.Title>) {
  return (
    <BaseDialog.Title
      className={cn("text-base font-semibold glass:text-lg glass:font-bold minimal:font-medium", className)}
      {...props}
    />
  );
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof BaseDialog.Description>) {
  return <BaseDialog.Description className={cn("text-sm text-ink-muted", className)} {...props} />;
}

export function DialogBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-2 glass:px-7", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: ComponentProps<"footer">) {
  return (
    <footer
      className={cn("flex justify-end gap-2 p-5 pt-3 glass:justify-center glass:px-7 glass:pb-7", className)}
      {...props}
    />
  );
}
