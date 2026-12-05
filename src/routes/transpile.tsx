import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Page } from "@/components/app-shell";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { api, useBackend } from "@/lib/backend";
import { type UserFunction, validateLatex } from "@/lib/divisor";
import { useDebounced } from "@/lib/debounce";
import {
  EXAMPLES,
  fmtComplex,
  type Language,
  type LeanCheck,
  languages,
  leanCheck,
  leanStatus,
  relErr,
  type TranspileResult,
  transpile,
} from "@/lib/transpile";
import { usePlot } from "@/stores/plot";

export const Route = createFileRoute("/transpile")({
  component: TranspilePage,
  validateSearch: (s: Record<string, unknown>): { src?: string } =>
    typeof s.src === "string" && s.src ? { src: s.src } : {},
});

function LangPicker(props: {
  value: string;
  langs: Language[];
  onChange: (v: string) => void;
  readersOnly?: boolean;
  label: string;
}) {
  const shown = props.readersOnly ? props.langs.filter((l) => l.reads) : props.langs;
  const items = Object.fromEntries(shown.map((l) => [l.id, l.label]));
  return (
    <Select items={items} value={props.value} onValueChange={(v) => v && props.onChange(v as string)}>
      <SelectTrigger size="sm" aria-label={props.label} className="min-w-52" />
      <SelectContent>
        {shown.map((l) => (
          <SelectItem key={l.id} value={l.id}>
            {l.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TranspilePage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const navigate = useNavigate();
  const pick = usePlot((s) => s.pick);
  const [langs, setLangs] = useState<Language[]>([]);
  const [from, setFrom] = useState("latex");
  const [to, setTo] = useState("pseudolang");
  const incoming = Route.useSearch().src;
  const [src, setSrc] = useState<string>(incoming ?? EXAMPLES.latex ?? "");
  const [result, setResult] = useState<TranspileResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lean, setLean] = useState<{ available: boolean; reason: string } | null>(null);
  const [leanResult, setLeanResult] = useState<LeanCheck | null>(null);
  const [leanBusy, setLeanBusy] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [savable, setSavable] = useState<{ ok: boolean; message: string } | null>(null);
  const debouncedSrc = useDebounced(src, 400);

  useEffect(() => {
    if (!ready) return;
    languages().then(setLangs, (e) => setError(String(e)));
    leanStatus().then(setLean, () => setLean(null));
  }, [ready]);

  useEffect(() => {
    if (!ready || !debouncedSrc.trim()) {
      setResult(null);
      return;
    }
    let live = true;
    setBusy(true);
    setLeanResult(null);
    transpile(debouncedSrc, from, to)
      .then((r) => {
        if (!live) return;
        setResult(r);
        setError(null);
      })
      .catch((e) => live && setError(String(e).replace(/^Error:\s*/, "")))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [ready, debouncedSrc, from, to]);

  // Only a product term in k can become a user function; check the LaTeX the way the Plot page does.
  useEffect(() => {
    if (!result?.latex) {
      setSavable(null);
      return;
    }
    let live = true;
    validateLatex(result.latex, true).then(
      (v) =>
        live &&
        setSavable({
          ok: v.ok && v.mode === "term",
          message:
            v.ok && v.mode !== "term"
              ? "Only a product term in k can be saved; this one can still be plotted."
              : v.message,
        }),
      () => live && setSavable(null),
    );
    return () => {
      live = false;
    };
  }, [result?.latex]);

  const swap = () => {
    if (!result) return;
    const target = langs.find((l) => l.id === to);
    if (!target?.reads) return;
    setSrc(to === "lean" ? result.output.replace(/^--.*\n/, "") : result.output);
    setFrom(to);
    setTo(from);
  };

  const plot = () => {
    if (!result?.latex) return;
    pick({ source: "custom", custom: result.latex });
    navigate({ to: "/" });
  };

  const save = async () => {
    if (!result?.latex || !saveName.trim()) return;
    try {
      const fn = await api<UserFunction>("/api/user-functions", {
        method: "POST",
        body: JSON.stringify({ name: saveName.trim(), latex: result.latex }),
      });
      toast.success(`Saved as ${fn.id}`, { description: fn.name });
      setSaveName("");
    } catch (e) {
      toast.error("Couldn't save", { description: String(e) });
    }
  };

  const runLean = async () => {
    if (!result) return;
    setLeanBusy(true);
    try {
      setLeanResult(await leanCheck(result.output));
    } catch (e) {
      setLeanResult({ ran: false, ok: false, message: String(e) });
    } finally {
      setLeanBusy(false);
    }
  };

  const worst = useMemo(() => {
    const errs = (result?.samples ?? [])
      .map((s) => relErr(s.source, s.output))
      .filter((e): e is number => e !== null);
    return errs.length ? Math.max(...errs) : null;
  }, [result]);

  return (
    <Page
      title="Transpiler"
      description="Move a formula between LaTeX, Python, pseudolang, Lean 4, Mathematica, Maple, PARI/GP and SymPy. Every conversion goes through one SymPy form and is read back and checked numerically."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center gap-2">
            <CardTitle className="mr-auto">From</CardTitle>
            <LangPicker label="Source language" value={from} langs={langs} readersOnly onChange={setFrom} />
            <Button size="sm" variant="ghost" onClick={() => setSrc(EXAMPLES[from] ?? "")}>
              Example
            </Button>
          </CardHeader>
          <CardBody>
            <Textarea
              value={src}
              onChange={(e) => setSrc(e.target.value)}
              spellCheck={false}
              rows={8}
              className="font-mono text-sm"
              aria-label="Source formula"
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center gap-2">
            <CardTitle className="mr-auto">To</CardTitle>
            <LangPicker label="Target language" value={to} langs={langs} onChange={setTo} />
            <Button
              size="sm"
              variant="ghost"
              onClick={swap}
              disabled={!result || !langs.find((l) => l.id === to)?.reads}
            >
              Swap
            </Button>
            {result && <CopyButton text={result.output} />}
          </CardHeader>
          <CardBody className="flex flex-col gap-2">
            <pre className="min-h-40 overflow-x-auto whitespace-pre-wrap rounded-field bg-surface-sunken p-3 font-mono text-sm">
              {result?.output ?? " "}
            </pre>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {busy && <Spinner size="sm" />}
              {result?.checked === true && <Badge tone="good">Equivalent</Badge>}
              {result?.checked === false && <Badge tone="bad">Not equivalent</Badge>}
              {result?.checked === null && <Badge>Output only, not read back</Badge>}
              {result?.check && <span className="text-ink-muted">{result.check}</span>}
              {to === "lean" && (
                <>
                  <Badge
                    tone={leanResult?.ran ? (leanResult.ok ? "good" : "bad") : "warn"}
                    title={lean?.reason}
                  >
                    {leanResult?.ran
                      ? leanResult.ok
                        ? "Lean: elaborates"
                        : "Lean: errors"
                      : "Syntactic only"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!lean?.available || leanBusy || !result}
                    onClick={runLean}
                    title={lean?.reason || "Elaborate with Lean + Mathlib"}
                  >
                    {leanBusy ? <Spinner size="sm" /> : "Check with Lean"}
                  </Button>
                </>
              )}
            </div>
            {leanResult && leanResult.message && (
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-field bg-surface-sunken p-2 text-xs">
                {leanResult.message}
              </pre>
            )}
          </CardBody>
        </Card>
      </div>

      {error && <Callout tone="bad">{error}</Callout>}

      {result?.latex && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center gap-2">
            <CardTitle className="mr-auto">Formula</CardTitle>
            <Button size="sm" onClick={plot}>
              Plot it
            </Button>
            <Input
              size="sm"
              className="w-48"
              placeholder="Name to save as"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              disabled={!savable?.ok}
              aria-label="Function name"
            />
            <Button
              size="sm"
              variant="ghost"
              onClick={save}
              disabled={!savable?.ok || !saveName.trim()}
              title={savable?.message}
            >
              Save as function
            </Button>
          </CardHeader>
          <CardBody className="flex flex-col gap-2">
            <Tex block>{result.latex}</Tex>
            {savable && !savable.ok && <p className="text-ink-muted text-xs">{savable.message}</p>}
            <p className="font-mono text-ink-muted text-xs">
              SymPy: {result.ir}
              {result.params.length > 0 && <> · parameters: {result.params.join(", ")}</>}
            </p>
          </CardBody>
        </Card>
      )}

      {result && result.samples.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center gap-2">
            <CardTitle className="mr-auto">Numeric check</CardTitle>
            {worst !== null && (
              <span className="text-ink-muted text-sm">max relative error {worst.toExponential(2)}</span>
            )}
          </CardHeader>
          <CardBody>
            <p className="mb-2 text-ink-muted text-xs">
              Source and output evaluated at the same off-integer points, with every parameter set to the same
              fixed value on both sides.
            </p>
            <table className="w-full text-sm tabular-nums">
              <thead className="text-left text-ink-muted">
                <tr>
                  <th className="py-1 font-normal">z</th>
                  <th className="py-1 font-normal">source</th>
                  <th className="py-1 font-normal">output</th>
                  <th className="py-1 text-right font-normal">rel. error</th>
                </tr>
              </thead>
              <tbody>
                {result.samples.map((s) => {
                  const err = relErr(s.source, s.output);
                  return (
                    <tr key={fmtComplex(s.z)} className="border-ink-muted/20 border-t">
                      <td className="py-1 font-mono">{fmtComplex(s.z)}</td>
                      <td className="py-1 font-mono">{fmtComplex(s.source)}</td>
                      <td className="py-1 font-mono">{fmtComplex(s.output)}</td>
                      <td className="py-1 text-right font-mono">
                        {err === null ? "n/a" : err.toExponential(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}
    </Page>
  );
}
