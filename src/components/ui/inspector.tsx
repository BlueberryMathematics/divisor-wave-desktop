import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { cn } from "@/lib/utils";
import { useSettings } from "@/stores/settings";

/** Where page inspectors render, and how many are mounted (0 hides the panel and its toggle). */
export const useInspector = create<{
  host: HTMLElement | null;
  count: number;
  setHost: (host: HTMLElement | null) => void;
  mount: () => () => void;
}>((set) => ({
  host: null,
  count: 0,
  setHost: (host) => set({ host }),
  mount: () => {
    set((s) => ({ count: s.count + 1 }));
    return () => set((s) => ({ count: s.count - 1 }));
  },
}));

/**
 * The right-hand panel of the app shell (the AppShell renders it once). Pages fill it with
 * <Inspector>; it hides itself on pages that don't, and ⌥⌘I / Ctrl+Alt+B shows or hides it.
 */
export function InspectorHost({ className }: { className?: string }) {
  const open = useSettings((s) => s.inspectorOpen);
  const count = useInspector((s) => s.count);
  const setHost = useInspector((s) => s.setHost);
  return (
    <aside
      ref={setHost}
      data-slot="inspector"
      aria-label="Inspector"
      hidden={!open || count === 0}
      className={cn(
        "material-sunken mt-(--titlebar-h) flex h-[calc(100%-var(--titlebar-h))] w-72 shrink-0 flex-col gap-5 overflow-y-auto border-l p-4",
        "[[data-titlebar]_&]:border-t",
        "glass:m-2 glass:mt-(--titlebar-h) glass:h-[calc(100%-var(--titlebar-h)-0.5rem)] glass:rounded-surface glass:border glass:border-rim glass:shadow-surface",
        "mac-chrome:glass:mr-1.5 mac-chrome:glass:mb-1.5 mac-chrome:glass:h-[calc(100%-var(--titlebar-h)-0.375rem)] mac-chrome:glass:rounded-[12px]",
        "minimal:bg-transparent",
        className,
      )}
    />
  );
}

/** Content for the inspector, from whichever page is showing. */
export function Inspector({ children }: { children: ReactNode }) {
  const host = useInspector((s) => s.host);
  const mount = useInspector((s) => s.mount);
  useEffect(() => mount(), [mount]);
  return host ? createPortal(children, host) : null;
}

/** A titled group of facts or controls inside the inspector. */
export function InspectorSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}

/** Label/value rows: "Words 312". */
export function InspectorFacts({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      {items.map(([k, v], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: positional rows
        <div key={i} className="contents">
          <dt className="text-ink-muted">{k}</dt>
          <dd className="text-right tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
