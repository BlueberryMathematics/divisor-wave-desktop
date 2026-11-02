import { Toast } from "@base-ui/react/toast";
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "@/components/icons";
import { cn } from "@/lib/utils";

type Tone = "info" | "success" | "warning" | "error";

interface ToastOptions {
  description?: ReactNode;
  /** ms before it closes on its own; 0 keeps it until dismissed. Default 5000, errors 8000. */
  timeout?: number;
  action?: { label: string; onClick: () => void };
  id?: string;
}

const manager = Toast.createToastManager();

function show(tone: Tone | undefined, title: ReactNode, opts: ToastOptions = {}) {
  return manager.add({
    id: opts.id,
    title,
    type: tone,
    description: opts.description,
    timeout: opts.timeout ?? (tone === "error" ? 8000 : 5000),
    priority: tone === "error" ? "high" : "low",
    actionProps: opts.action ? { children: opts.action.label, onClick: opts.action.onClick } : undefined,
  });
}

/**
 * Callable from anywhere, including outside React:
 *   toast("Saved"), toast.success("Exported", { description: "3 files" }), toast.error(String(e))
 */
export const toast = Object.assign((title: ReactNode, opts?: ToastOptions) => show(undefined, title, opts), {
  info: (title: ReactNode, opts?: ToastOptions) => show("info", title, opts),
  success: (title: ReactNode, opts?: ToastOptions) => show("success", title, opts),
  warning: (title: ReactNode, opts?: ToastOptions) => show("warning", title, opts),
  error: (title: ReactNode, opts?: ToastOptions) => show("error", title, opts),
  dismiss: (id?: string) => manager.close(id),
  /** Shows `loading` until the promise settles, then swaps to `success` or `error`. */
  promise: <T,>(
    promise: Promise<T>,
    messages: {
      loading: string;
      success: string | ((v: T) => string);
      error: string | ((e: unknown) => string);
    },
  ) =>
    manager.promise(promise, {
      loading: { title: messages.loading, type: "loading" },
      success: (v) => ({
        title: typeof messages.success === "function" ? messages.success(v) : messages.success,
        type: "success",
      }),
      error: (e) => ({
        title: typeof messages.error === "function" ? messages.error(e) : messages.error,
        type: "error",
      }),
    }),
});

const ICONS: Record<string, ReactNode> = {
  info: <Info className="text-accent" />,
  success: <CheckCircle2 className="text-good" />,
  warning: <AlertTriangle className="text-warn" />,
  error: <XCircle className="text-bad" />,
  loading: (
    <svg viewBox="0 0 24 24" fill="none" className="animate-spin text-ink-muted" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  ),
};

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((t) => (
    <Toast.Root key={t.id} toast={t} data-slot="toast" className="toast">
      <Toast.Content className="toast-content flex items-start gap-3 p-3 pr-9">
        {t.type && ICONS[t.type] && <span className="mt-0.5 flex [&_svg]:size-4">{ICONS[t.type]}</span>}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Toast.Title className="text-sm font-medium" />
          <Toast.Description className="text-sm text-ink-muted" />
          {t.actionProps && (
            <Toast.Action className="mt-1.5 self-start rounded-control border bg-surface px-2.5 py-1 text-xs font-medium hover:bg-surface-sunken" />
          )}
        </div>
        <Toast.Close
          aria-label="Dismiss"
          className="absolute top-2.5 right-2.5 flex size-6 items-center justify-center rounded-control text-ink-muted hover:bg-surface-sunken hover:text-ink"
        >
          <X className="size-3.5" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}

/** Mount once at the app root. Toasts stack bottom-right; hover or focus (F6) expands them. */
export function Toaster({ className, limit = 4 }: { className?: string; limit?: number }) {
  return (
    <Toast.Provider toastManager={manager} limit={limit}>
      <Toast.Portal>
        <Toast.Viewport
          className={cn(
            "fixed right-4 bottom-4 z-toast w-[min(22rem,calc(100vw-2rem))] outline-none",
            className,
          )}
        >
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
