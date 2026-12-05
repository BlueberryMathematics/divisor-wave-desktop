import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Green3D } from "@/components/green/green-3d";
import { Tex } from "@/components/tex";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useBackend } from "@/lib/backend";
import { useDebounced } from "@/lib/debounce";
import { computeGreen, DEFAULT_GREEN, type GreenParams, type GreenResult } from "@/lib/green";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/green")({ component: GreenPage });

const FLUX = String.raw`\frac{1}{2\pi}\oint_{|z-n|=\varepsilon} \partial_\mathbf{n} \ln|b_N(z)|\,ds \;=\; Z_n \;=\; \tau(n)-2`;
const PRODUCT = String.raw`e^{\,\oint_{\partial\Omega_n} \partial_\mathbf{n} \ln|b_N|\,ds} = e^{2\pi Z_n} = \begin{cases} 1 & n \text{ prime} \\ e^{2\pi(\tau(n)-2)} & n \text{ composite} \end{cases}`;
const B_N = String.raw`b_N(z) = \prod_{k=2}^{N} \frac{\beta N}{k}\Bigl(\pi z \prod_{n=2}^{N}\Bigl(1-\frac{z^2}{n^2k^2}\Bigr)\Bigr)`;

function SliderRow(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-sm">
        <span>{props.label}</span>
        <span className="text-ink-muted tabular-nums">{props.value}</span>
      </div>
      <Slider
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        onValueChange={(v) => props.onChange(Array.isArray(v) ? v[0] : v)}
      />
    </div>
  );
}

function GreenPage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const [params, setParams] = useState<GreenParams>(DEFAULT_GREEN);
  const [arrows, setArrows] = useState(true);
  const [data, setData] = useState<GreenResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const query = useDebounced(params, 300);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    setBusy(true);
    computeGreen(query)
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
      })
      .catch((e) => live && setError(String(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [ready, query]);

  const set = (p: Partial<GreenParams>) => setParams((s) => ({ ...s, ...p }));
  const short = data?.rings.filter((r) => !r.prime && r.zeros < r.tau - 2) ?? [];

  return (
    <div className="flex flex-col gap-5 px-8 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-semibold text-xl">Product Green's theorem</h1>
          <p className="text-ink-muted text-sm">
            The flux of <Tex>{String.raw`\ln|b_N|`}</Tex> out of a small disk around each integer counts the
            zeros of <Tex>b_N</Tex> inside it: none at a prime, <Tex>{String.raw`\tau(n)-2`}</Tex> at a
            composite.
          </p>
        </div>
        {busy && <Spinner />}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <Card className="overflow-hidden">
          {data ? (
            <Green3D data={data} arrows={arrows} className="h-[560px] w-full" />
          ) : (
            <div className="flex h-[560px] items-center justify-center text-ink-muted">
              {error ?? (ready ? "Computing…" : "Waiting for the backend…")}
            </div>
          )}
        </Card>
        <Card>
          <CardBody className="flex flex-col gap-4">
            <SliderRow label="Truncation N" value={params.N} min={6} max={60} onChange={(N) => set({ N })} />
            <SliderRow
              label="Re max"
              value={params.xmax}
              min={6.5}
              max={60.5}
              step={1}
              onChange={(xmax) => set({ xmax })}
            />
            <SliderRow
              label="Disk radius ε"
              value={params.eps}
              min={0.1}
              max={0.9}
              step={0.05}
              onChange={(eps) => set({ eps })}
            />
            <SliderRow
              label="Im range ±"
              value={params.ymax}
              min={0.5}
              max={4}
              step={0.1}
              onChange={(y) => set({ ymin: -y, ymax: y })}
            />
            <div className="flex items-center justify-between text-sm">
              <span>Normal derivative arrows</span>
              <Switch checked={arrows} onCheckedChange={setArrows} />
            </div>
            <div className="flex flex-col gap-1 text-ink-muted text-xs">
              <span>
                <span className="text-[#34d399]">green ring</span>: prime, flux 0
              </span>
              <span>
                <span className="text-[#f97316]">orange ring</span>: composite, label n·zeros
              </span>
              <span>Drag to rotate, scroll to zoom, hover a ring for its flux.</span>
            </div>
          </CardBody>
        </Card>
      </div>

      {short.length > 0 && data && (
        <Callout tone="warn" title="Truncation too small">
          With N = {data.N}, {short.length} composite{short.length === 1 ? "" : "s"} (first {short[0]?.n})
          lose factors, so the zero count drops below τ(n) − 2. Raise N to at least Re max / 2.
        </Callout>
      )}

      {data && (
        <Card>
          <CardHeader>
            <CardTitle>Flux around each integer</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="flex flex-wrap gap-1.5">
              {data.rings.map((r) => (
                <div
                  key={r.n}
                  title={`flux/2π = ${r.flux}, τ(n) − 2 = ${r.tau - 2}, e^{2π·flux} = ${r.product?.toExponential(3) ?? "∞"}`}
                  className={cn(
                    "flex w-14 flex-col items-center rounded-control border px-1 py-1 text-xs tabular-nums",
                    r.prime ? "border-[#34d399]/50 text-[#34d399]" : "border-[#f97316]/50 text-[#f97316]",
                  )}
                >
                  <span className="font-semibold">{r.n}</span>
                  <span>{r.flux.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What is plotted</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-2 text-sm">
            <Tex block>{B_N}</Tex>
            <p className="text-ink-muted">
              The surface is <Tex>{String.raw`\ln|b_N(z)|`}</Tex> (clipped below, since it goes to −∞ at every
              zero). The rings are the circles <Tex>{String.raw`|z-n|=\varepsilon`}</Tex> and the arrows the
              outward normal derivative <Tex>{String.raw`\partial_\mathbf{n}\ln|b_N|`}</Tex> on them: around a
              composite they all point out of the well, around a prime they cancel.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>The identity</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-2 text-sm">
            <Tex block>{FLUX}</Tex>
            <Tex block>{PRODUCT}</Tex>
            <p className="text-ink-muted">
              This is the argument principle written multiplicatively. It needs a fixed truncation N (with the
              upper limit tied to Re z the factor count jumps at each integer and ln|b| isn't harmonic there),
              and N ≥ n/2 for the count to reach τ(n) − 2.
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
