import { type ReactNode, useState } from "react";
import { Ban, Check, ShieldQuestion, Wrench, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CopyButton } from "@/components/ui/copy-button";
import { Shimmer } from "@/components/ui/shimmer";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { formatDuration } from "./format";

export type ToolStatus = "pending" | "running" | "approval" | "done" | "error" | "denied";

const STATUS: Record<ToolStatus, { label: string; icon: ReactNode; tone: string }> = {
  pending: {
    label: "Queued",
    icon: <span className="size-1.5 rounded-full bg-current" />,
    tone: "text-ink-muted",
  },
  running: { label: "Running", icon: <Spinner size="sm" label="Running" />, tone: "text-accent" },
  approval: { label: "Needs approval", icon: <ShieldQuestion />, tone: "text-warn" },
  done: { label: "Done", icon: <Check />, tone: "text-good" },
  error: { label: "Failed", icon: <X />, tone: "text-bad" },
  denied: { label: "Denied", icon: <Ban />, tone: "text-ink-muted" },
};

const stringify = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));

/**
 * One tool the agent called: its name, status, input and output. Collapsed by default; it opens
 * itself, and can't be closed, while it's waiting on the user's approval.
 */
export function ToolCall({
  name,
  title,
  icon = <Wrench />,
  status,
  input,
  output,
  error,
  durationMs,
  children,
  defaultOpen = false,
  className,
}: {
  /** The tool's id, shown in monospace: `read_file`. */
  name: string;
  /** A human line about this call: "Reading src/app.tsx". */
  title?: ReactNode;
  icon?: ReactNode;
  status: ToolStatus;
  input?: unknown;
  output?: ReactNode | unknown;
  error?: ReactNode;
  durationMs?: number;
  /** Rendered under the details; put <ToolApproval> here while status is "approval". */
  children?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const pinned = status === "approval";
  const s = STATUS[status];
  const outputNode =
    output == null
      ? null
      : typeof output === "object" && !isReactNode(output)
        ? stringify(output)
        : (output as ReactNode);

  return (
    <Collapsible
      open={open || pinned}
      onOpenChange={(o) => !pinned && setOpen(o)}
      data-slot="tool-call"
      data-status={status}
      className={cn(
        "overflow-hidden rounded-surface border bg-surface-raised text-sm",
        "data-[status=approval]:border-warn/50",
        "glass:border-rim glass:bg-ink/4",
        "minimal:rounded-none minimal:border-0 minimal:border-l minimal:bg-transparent minimal:pl-3",
        className,
      )}
    >
      <CollapsibleTrigger
        chevron={false}
        className="w-full gap-2.5 px-3 py-2 hover:bg-surface-sunken/60 minimal:px-0 minimal:hover:bg-transparent"
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-item bg-surface-sunken text-ink-muted glass:rounded-full minimal:bg-transparent [&_svg]:size-3.5">
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <code className="shrink-0 font-mono text-xs text-ink">{name}</code>
          {title && (
            <span className="truncate text-ink-muted">
              {status === "running" ? <Shimmer>{title}</Shimmer> : title}
            </span>
          )}
        </span>
        {durationMs != null && status !== "running" && (
          <span className="shrink-0 text-xs text-ink-muted tabular-nums">{formatDuration(durationMs)}</span>
        )}
        <span
          className={cn("flex shrink-0 items-center gap-1 text-xs [&_svg]:size-3.5", s.tone)}
          title={s.label}
        >
          {s.icon}
          <span className="sr-only">{s.label}</span>
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex flex-col gap-3 border-t px-3 py-3 minimal:border-t-0 minimal:px-0">
          {input !== undefined && <Payload label="Input" text={stringify(input)} />}
          {outputNode != null &&
            (typeof outputNode === "string" ? <Payload label="Output" text={outputNode} /> : outputNode)}
          {error && <div className="text-bad">{error}</div>}
          {children}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

const isReactNode = (v: unknown) => typeof v === "object" && v !== null && "$$typeof" in v;

function Payload({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink-muted">{label}</span>
        <CopyButton text={text} label={`Copy ${label.toLowerCase()}`} className="-my-1" />
      </div>
      <pre className="max-h-56 overflow-auto rounded-item bg-surface-sunken p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-ink glass:bg-ink/6 minimal:bg-transparent minimal:p-0">
        {text}
      </pre>
    </div>
  );
}

/** Allow / Always allow / Deny for a tool call that needs the user's say-so. */
export function ToolApproval({
  onAllow,
  onAlwaysAllow,
  onDeny,
  children = "Run this tool?",
}: {
  onAllow: () => void;
  onAlwaysAllow?: () => void;
  onDeny: () => void;
  children?: ReactNode;
}) {
  return (
    <div data-slot="tool-approval" className="flex flex-wrap items-center gap-2">
      <span className="mr-auto text-sm text-ink">{children}</span>
      <Button size="sm" variant="ghost" onClick={onDeny}>
        Deny
      </Button>
      {onAlwaysAllow && (
        <Button size="sm" variant="secondary" onClick={onAlwaysAllow}>
          Always allow
        </Button>
      )}
      <Button size="sm" onClick={onAllow}>
        Allow
      </Button>
    </div>
  );
}

/**
 * Folds a run of tool calls into one line ("Used 4 tools"). Pass `pinned` while any call inside
 * waits for approval, so it can't hide the question.
 */
export function ToolGroup({
  count,
  running = false,
  pinned = false,
  children,
  className,
}: {
  count: number;
  running?: boolean;
  pinned?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open || pinned}
      onOpenChange={(o) => !pinned && setOpen(o)}
      className={cn("flex flex-col gap-2", className)}
    >
      <CollapsibleTrigger className="w-fit text-ink-muted hover:text-ink">
        <Wrench className="size-3.5" />
        {running ? (
          <Shimmer>Using tools…</Shimmer>
        ) : (
          <span>
            Used {count} {count === 1 ? "tool" : "tools"}
          </span>
        )}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex flex-col gap-2">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
