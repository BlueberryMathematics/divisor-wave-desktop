import { Badge } from "@/components/ui/badge";
import { type BackendStatus, useBackend } from "@/lib/backend";

const LABELS: Record<BackendStatus["state"], [string, "good" | "warn" | "bad" | "neutral"]> = {
  ready: ["Backend ready", "good"],
  starting: ["Backend starting", "warn"],
  failed: ["Backend failed", "bad"],
  stopped: ["Backend stopped", "neutral"],
  disabled: ["Backend off", "neutral"],
};

export function BackendBadge({ compact = false }: { compact?: boolean }) {
  const status = useBackend((s) => s.status);
  const [label, tone] = LABELS[status.state];
  return (
    <Badge tone={tone} title={status.state === "failed" ? status.message : label}>
      <span className="size-1.5 rounded-full bg-current" />
      {!compact && label}
    </Badge>
  );
}
