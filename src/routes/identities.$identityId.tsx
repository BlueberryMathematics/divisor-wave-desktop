import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Page } from "@/components/app-shell";
import { Activity, ChevronLeft, Code2, RotateCw } from "@/components/icons";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useBackend } from "@/lib/backend";
import {
  type CheckLine,
  derivationRoots,
  describeDerivation,
  fmtError,
  type IdentityDetail,
  identities,
  plottable,
  statusTone,
  type VerifyResult,
} from "@/lib/identities";
import { usePlot } from "@/stores/plot";

export const Route = createFileRoute("/identities/$identityId")({ component: IdentityPage });

function IdentityPage() {
  const { identityId } = Route.useParams();
  const ready = useBackend((s) => s.status.state === "ready");
  const navigate = useNavigate();
  const pick = usePlot((s) => s.pick);
  const [item, setItem] = useState<IdentityDetail | null>(null);
  const [check, setCheck] = useState<VerifyResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = () => {
    setChecking(true);
    identities
      .verify(identityId)
      .then(setCheck, (e) => setError(String(e)))
      .finally(() => setChecking(false));
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: verify reads identityId, which is a dep
  useEffect(() => {
    if (!ready) return;
    setItem(null);
    setCheck(null);
    identities.get(identityId).then(
      (d) => {
        setItem(d);
        if (d.kind !== "definition") verify();
      },
      (e) => setError(String(e)),
    );
  }, [ready, identityId]);

  const plotSide = (tex: string) => {
    pick({ source: "custom", custom: plottable(tex) });
    void navigate({ to: "/" });
  };

  const status = check?.status ?? item?.status;

  return (
    <Page
      title={item?.name ?? identityId}
      description={item ? item.section || item.ref : undefined}
      actions={
        <Link to="/identities" className="flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
          <ChevronLeft className="size-4" /> All identities
        </Link>
      }
    >
      {error && <Callout tone="bad">{error}</Callout>}
      {!item ? (
        !error && <Spinner />
      ) : (
        <>
          <Card>
            <CardBody className="flex flex-col gap-3 pt-5">
              <div className="flex flex-wrap items-center gap-2">
                {status && <Badge tone={statusTone(status)}>{status}</Badge>}
                <Badge>{item.origin}</Badge>
                {item.tags.map((t) => (
                  <Badge key={t}>{t}</Badge>
                ))}
                <span className="ml-auto text-xs text-ink-muted">
                  {item.ref}
                  {item.page != null && ` · p. ${item.page_approx ? "~" : ""}${item.page}`}
                </span>
              </div>
              <Tex block>{`${item.lhs} ${item.kind === "definition" ? ":=" : "="} ${item.rhs}`}</Tex>
              {item.conditions && <p className="text-sm text-ink-muted">Conditions: {item.conditions}</p>}
              {item.notes && <p className="text-sm">{item.notes}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => plotSide(item.lhs)}>
                  <Activity /> Plot LHS
                </Button>
                <Button size="sm" variant="secondary" onClick={() => plotSide(item.rhs)}>
                  <Activity /> Plot RHS
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void navigate({ to: "/transpile", search: { src: plottable(item.rhs) } })}
                >
                  <Code2 /> Open in Transpiler
                </Button>
              </div>
            </CardBody>
          </Card>

          {item.derivation && (
            <Card>
              <CardHeader>
                <CardTitle>Derived from</CardTitle>
              </CardHeader>
              <CardBody className="flex flex-col gap-2">
                <p className="font-mono text-xs text-ink-muted">{describeDerivation(item.derivation)}</p>
                <div className="flex flex-wrap gap-2">
                  {derivationRoots(item.derivation).map((id) => (
                    <Link
                      key={id}
                      to="/identities/$identityId"
                      params={{ identityId: id }}
                      className="text-sm text-accent hover:underline"
                    >
                      {id}
                    </Link>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {item.kind !== "definition" && (
            <Card>
              <CardHeader className="flex flex-row items-center gap-2">
                <CardTitle>Numeric check</CardTitle>
                {check && (
                  <span className="text-sm text-ink-muted tabular-nums">
                    max error {fmtError(check.max_error)}
                    {check.tol != null && ` (tolerance ${fmtError(check.tol)})`}
                  </span>
                )}
                <Button size="sm" variant="ghost" className="ml-auto" disabled={checking} onClick={verify}>
                  {checking ? <Spinner size="sm" /> : <RotateCw />} Re-run
                </Button>
              </CardHeader>
              <CardBody className="flex flex-col gap-4">
                {check?.error && <Callout tone="bad">{check.error}</Callout>}
                {check?.line && <ErrorPlot line={check.line} tol={check.tol ?? 1e-10} />}
                {check && check.points.length > 0 && (
                  <table className="w-full text-sm tabular-nums">
                    <thead className="text-left text-ink-muted">
                      <tr>
                        <th className="py-1 font-normal">at</th>
                        <th className="py-1 font-normal">LHS</th>
                        <th className="py-1 font-normal">RHS</th>
                        <th className="py-1 font-normal">|error|</th>
                      </tr>
                    </thead>
                    <tbody>
                      {check.points.map((p) => (
                        <tr key={JSON.stringify(p.at)} className="border-t align-top">
                          <td className="py-1 pr-3 font-mono text-xs">
                            {Object.entries(p.at)
                              .map(([k, v]) => `${k}=${v}`)
                              .join(", ") || "n/a"}
                          </td>
                          <td className="py-1 pr-3 font-mono text-xs break-all">{p.lhs}</td>
                          <td className="py-1 pr-3 font-mono text-xs break-all">{p.rhs}</td>
                          <td className={p.error > (check.tol ?? 1e-10) ? "py-1 text-bad" : "py-1"}>
                            {fmtError(p.error)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {check?.symbolic && (
                  <p className="text-sm text-ink-muted">
                    SymPy:{" "}
                    {check.symbolic.equal === true
                      ? "simplifies to 0"
                      : check.symbolic.equal === false
                        ? `residual ${check.symbolic.residual}`
                        : `could not decide (${check.symbolic.residual})`}
                  </p>
                )}
              </CardBody>
            </Card>
          )}

          {item.formulas.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Lab formulas using it</CardTitle>
              </CardHeader>
              <CardBody>
                <ul className="flex flex-col gap-2">
                  {item.formulas.map((f) => (
                    <li key={f.id}>
                      <Link
                        to="/lab/formulas"
                        search={{ id: f.id }}
                        className="flex flex-col hover:text-accent"
                      >
                        <span className="text-sm">{f.name}</span>
                        <Tex className="overflow-x-auto text-sm">{f.latex}</Tex>
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </>
      )}
    </Page>
  );
}

const W = 640;
const H = 180;
const PAD = 36;

/** log10 |LHS - RHS| along the check line, dashed at the tolerance; zeros sit on the 1e-30 floor. */
export function ErrorPlot({ line, tol: tolerance }: { line: CheckLine; tol: number }) {
  const pts = line.x
    .map((x, i) => ({ x, e: line.error[i] }))
    .filter((p): p is { x: number; e: number } => p.e != null && Number.isFinite(p.e));
  if (pts.length < 2) return <p className="text-sm text-ink-muted">Not enough finite points to plot.</p>;
  const ys = pts.map((p) => Math.log10(Math.max(p.e, 1e-30)));
  const x0 = Math.min(...pts.map((p) => p.x));
  const x1 = Math.max(...pts.map((p) => p.x));
  const y0 = Math.floor(Math.min(...ys, -12));
  const y1 = Math.ceil(Math.max(...ys, 0));
  const sx = (x: number) => PAD + ((x - x0) / (x1 - x0 || 1)) * (W - PAD - 8);
  const sy = (y: number) => 8 + (1 - (y - y0) / (y1 - y0 || 1)) * (H - PAD);
  const path = pts
    .map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(ys[i] ?? y0).toFixed(1)}`)
    .join("");
  const tol = sy(Math.log10(tolerance));
  const ticks = [y0, Math.round((y0 + y1) / 2), y1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`log10 error along ${line.var}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD} x2={W - 8} y1={sy(t)} y2={sy(t)} className="stroke-ink/10" />
          <text x={PAD - 4} y={sy(t) + 4} textAnchor="end" className="fill-ink-muted text-[10px]">
            1e{t}
          </text>
        </g>
      ))}
      <line x1={PAD} x2={W - 8} y1={tol} y2={tol} className="stroke-warn" strokeDasharray="4 4" />
      <path d={path} fill="none" className="stroke-accent" strokeWidth={1.75} />
      <text x={PAD} y={H - 6} className="fill-ink-muted text-[10px]">
        {line.var} = {x0.toPrecision(3)}
      </text>
      <text x={W - 8} y={H - 6} textAnchor="end" className="fill-ink-muted text-[10px]">
        {x1.toPrecision(3)}
      </text>
    </svg>
  );
}
