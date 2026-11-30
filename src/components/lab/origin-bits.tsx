import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ORIGINS, type OeisState, type Origin, type OriginCounts, originRef } from "@/lib/lab";

const ORIGIN_LABEL = Object.fromEntries(ORIGINS.map((o) => [o.value, o.label])) as Record<Origin, string>;

export function OriginBadge({ origin, className }: { origin: Origin; className?: string }) {
  return (
    <Badge tone={origin === "mine" ? "good" : "neutral"} className={className}>
      {ORIGIN_LABEL[origin] ?? origin}
    </Badge>
  );
}

/** The origin's ref as a link: the paper in the library, an OEIS page or a URL. */
export function OriginRef({ origin, refText }: { origin: Origin; refText: string | null | undefined }) {
  const r = originRef(origin, refText);
  if (!r) return null;
  if (r.paperId)
    return (
      <Link to="/papers/$paperId" params={{ paperId: r.paperId }} className="text-accent hover:underline">
        {r.text}
      </Link>
    );
  return r.href ? (
    <a href={r.href} target="_blank" rel="noreferrer" className="text-accent hover:underline">
      {r.text}
    </a>
  ) : (
    <span>{r.text}</span>
  );
}

export function OriginPills({
  value,
  onValueChange,
  counts,
}: {
  value: Origin;
  onValueChange: (o: Origin) => void;
  counts: OriginCounts | null;
}) {
  return (
    <SegmentedControl
      aria-label="Origin"
      size="sm"
      value={value}
      onValueChange={onValueChange}
      options={ORIGINS.map((o) => ({
        value: o.value,
        label: (
          <span className="flex items-center gap-1.5">
            {o.label}
            {counts && <span className="text-ink-muted tabular-nums">{counts.counts[o.value] ?? 0}</span>}
          </span>
        ),
      }))}
    />
  );
}

const STATE: Record<OeisState, { label: string; short: string; tone: "warn" | "neutral" }> = {
  fetched: { label: "fetched", short: "fetched", tone: "neutral" },
  linked: { label: "linked, not fetched", short: "linked", tone: "neutral" },
  queued: { label: "queued for tester", short: "queued", tone: "warn" },
};

export function OeisStateBadge({
  state,
  short,
  className,
}: {
  state: OeisState;
  short?: boolean;
  className?: string;
}) {
  const s = STATE[state];
  return (
    <Badge tone={s.tone} className={className} title={s.label}>
      {short ? s.short : s.label}
    </Badge>
  );
}

export function MineBadge() {
  return <Badge tone="good">mine</Badge>;
}
