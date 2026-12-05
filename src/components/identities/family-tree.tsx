import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useBackend } from "@/lib/backend";
import { dedupe, describeDerivation, statusTone, type TreeNode } from "@/lib/identities";

/** Identities by family, with the ones derived from each nested under it. */
export function FamilyTree() {
  const [data, setData] = useState<Awaited<ReturnType<typeof dedupe.tree>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = useBackend((s) => s.status.state === "ready");
  useEffect(() => {
    if (ready) dedupe.tree().then(setData, (e) => setError(String(e)));
  }, [ready]);
  if (error) return <Callout tone="bad">{error}</Callout>;
  if (!data) return <Spinner />;
  return (
    <div className="flex flex-col gap-4">
      {data.families.map((f) => (
        <Card key={f.family}>
          <CardHeader>
            <CardTitle>
              {f.label} <span className="text-sm font-normal text-ink-muted">({f.roots.length})</span>
            </CardTitle>
          </CardHeader>
          <CardBody>
            <ul className="flex flex-col gap-2">
              {f.roots.map((n) => (
                <Node key={n.id} node={n} />
              ))}
            </ul>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

function Node({ node }: { node: TreeNode }) {
  return (
    <li className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/identities/$identityId"
          params={{ identityId: node.id }}
          className="text-sm font-medium hover:text-accent"
        >
          {node.name}
        </Link>
        <Badge tone={statusTone(node.status)}>{node.status}</Badge>
        {node.derivation && (
          <span className="font-mono text-xs text-ink-muted">{describeDerivation(node.derivation)}</span>
        )}
      </div>
      <div className="overflow-x-auto text-sm">
        <Tex>{`${node.lhs} = ${node.rhs}`}</Tex>
      </div>
      {node.children.length > 0 && (
        <ul className="ml-3 flex flex-col gap-2 border-l pl-3">
          {node.children.map((c) => (
            <Node key={c.id} node={c} />
          ))}
        </ul>
      )}
    </li>
  );
}
