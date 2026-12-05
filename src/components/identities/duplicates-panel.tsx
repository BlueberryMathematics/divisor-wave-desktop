import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Check, RotateCw, XCircle } from "@/components/icons";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useBackend } from "@/lib/backend";
import { type DupBrief, type Duplicates, type DupMember, dedupe, statusTone } from "@/lib/identities";

const HOW_LABEL: Record<DupMember["how"], string> = {
  form: "same form",
  values: "same values",
  scaled: "scaled",
  substitution: "substitution",
  linked: "linked",
};

/** Find duplicates: groups under a canonical identity, each member merged into it or kept separate. */
export function DuplicatesPanel({ onChange }: { onChange?: () => void }) {
  const [data, setData] = useState<Duplicates | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = useBackend((s) => s.status.state === "ready");

  const load = useCallback(() => {
    if (!ready) return;
    setLoading(true);
    dedupe
      .groups()
      .then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e) => setError(String(e)),
      )
      .finally(() => setLoading(false));
  }, [ready]);

  useEffect(load, [load]);

  const decide = (m: DupMember, head: DupBrief, decision: "merge" | "separate") =>
    dedupe.decide([{ id: m.id, duplicate_of: head.id, decision, how: m.how }]).then(
      (r) => {
        toast.success(
          `${decision === "merge" ? "Merged" : "Kept separate"}${r.shared ? "" : ", queued for the lab writer"}`,
        );
        load();
        onChange?.();
      },
      (e) => toast.error(String(e)),
    );

  if (error) return <Callout tone="bad">{error}</Callout>;
  if (!data) return <Spinner />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
        <span>
          {data.pending} to review across {data.groups.length} groups · {data.merged} merged ·{" "}
          {data.kept_separate} kept separate · {data.identities} identities checked
        </span>
        <Button size="sm" variant="ghost" className="ml-auto" disabled={loading} onClick={load}>
          {loading ? <Spinner size="sm" /> : <RotateCw />} Rescan
        </Button>
      </div>
      {data.groups.length === 0 && (
        <EmptyState
          title="No duplicates"
          description="Nothing shares a form, a substitution or its values."
        />
      )}
      {data.groups.map((g) => (
        <Card key={`${g.canonical.id}:${g.members.map((m) => m.id).join(",")}`}>
          <CardBody className="flex flex-col gap-3 pt-4">
            <Row item={g.canonical}>
              <Badge>canonical</Badge>
            </Row>
            {g.members.map((m) => (
              <div key={m.id} className="flex flex-col gap-1 border-t pt-3">
                <Row item={m}>
                  <Badge tone={m.how === "form" ? "bad" : "warn"}>{HOW_LABEL[m.how]}</Badge>
                  {m.state !== "pending" && <Badge tone="neutral">{m.state}</Badge>}
                </Row>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-ink-muted">{m.detail}</span>
                  {m.state === "pending" && (
                    <div className="ml-auto flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => decide(m, g.canonical, "merge")}>
                        <Check /> Merge
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => decide(m, g.canonical, "separate")}>
                        <XCircle /> Keep separate
                      </Button>
                    </div>
                  )}
                  {m.state === "merged" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() => decide(m, g.canonical, "separate")}
                    >
                      Undo merge
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

function Row({ item, children }: { item: DupBrief; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/identities/$identityId"
          params={{ identityId: item.id }}
          className="font-medium hover:text-accent"
        >
          {item.name}
        </Link>
        <Badge tone={statusTone(item.status)}>{item.status}</Badge>
        {children}
        <span className="ml-auto text-xs text-ink-muted">
          {item.origin} · {item.id}
        </span>
      </div>
      <div className="overflow-x-auto">
        <Tex>{`${item.lhs} = ${item.rhs}`}</Tex>
      </div>
    </div>
  );
}
