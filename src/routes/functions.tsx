import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Page } from "@/components/app-shell";
import { Pencil, Plus, Trash2 } from "@/components/icons";
import { NumberField } from "@/components/number-field";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/backend";
import { type FunctionInfo, type UserFunction, useApi, type Validation, validateLatex } from "@/lib/divisor";

export const Route = createFileRoute("/functions")({ component: Functions });

const EXAMPLE = String.raw`\beta \frac{x}{k} \sin\!\left(\frac{\pi z}{k}\right)`;

interface Draft {
  id: string | null;
  name: string;
  latex: string;
  m: number | null;
  beta: number | null;
}

const EMPTY: Draft = { id: null, name: "", latex: EXAMPLE, m: 0.0125, beta: 0.054 };

/** Every function the plotter knows, and an editor for your own product terms. */
function Functions() {
  const { data: functions, reload } = useApi<FunctionInfo[]>("/api/functions");
  const { data: mine, reload: reloadMine } = useApi<UserFunction[]>("/api/user-functions");
  const [draft, setDraft] = useState<Draft | null>(null);

  const refresh = () => {
    reload();
    reloadMine();
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/user-functions/${id}`, { method: "DELETE" });
      refresh();
    } catch (e) {
      toast.error("Couldn't delete", { description: String(e) });
    }
  };

  return (
    <Page
      title="Functions"
      description="The library from the paper, plus product terms you define yourself."
      actions={
        <Button onClick={() => setDraft(EMPTY)}>
          <Plus /> New function
        </Button>
      }
    >
      {draft && (
        <Editor
          draft={draft}
          onCancel={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            refresh();
          }}
        />
      )}

      {mine && mine.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Yours</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col divide-y">
            {mine.map((f) => (
              <div key={f.id} className="flex items-center gap-3 py-2">
                <Badge>{f.id}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{f.name}</div>
                  <Tex className="text-sm">{String.raw`\prod_{k=2}^{\lfloor x\rfloor}` + f.latex}</Tex>
                </div>
                <IconButton
                  size="sm"
                  label="Edit"
                  icon={<Pencil />}
                  onClick={() =>
                    setDraft({
                      id: f.id,
                      name: f.name,
                      latex: f.latex,
                      m: f.defaults.m,
                      beta: f.defaults.beta,
                    })
                  }
                />
                <IconButton size="sm" label="Delete" icon={<Trash2 />} onClick={() => remove(f.id)} />
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Library</CardTitle>
        </CardHeader>
        <CardBody className="flex flex-col divide-y">
          {functions
            ?.filter((f) => !f.user)
            .map((f) => (
              <div key={f.id} className="flex flex-col gap-1 py-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Badge>{f.id}</Badge> {f.name}
                </div>
                {f.latex ? (
                  <Tex block>{f.latex}</Tex>
                ) : (
                  <span className="text-sm text-ink-muted">No closed form written out yet.</span>
                )}
              </div>
            ))}
        </CardBody>
      </Card>
    </Page>
  );
}

function Editor({ draft, onCancel, onSaved }: { draft: Draft; onCancel: () => void; onSaved: () => void }) {
  const [d, setD] = useState(draft);
  const [check, setCheck] = useState<Validation | null>(null);

  useEffect(() => setD(draft), [draft]);

  // Validate as you type, debounced.
  useEffect(() => {
    if (!d.latex.trim()) {
      setCheck(null);
      return;
    }
    const t = setTimeout(() => validateLatex(d.latex).then(setCheck, () => setCheck(null)), 300);
    return () => clearTimeout(t);
  }, [d.latex]);

  const save = async () => {
    const body = JSON.stringify({
      name: d.name.trim(),
      latex: d.latex,
      defaults: { m: d.m ?? 0.0125, beta: d.beta ?? 0.054 },
    });
    try {
      if (d.id) await api(`/api/user-functions/${d.id}`, { method: "PUT", body });
      else await api("/api/user-functions", { method: "POST", body });
      toast.success(`Saved ${d.name.trim()}`);
      onSaved();
    } catch (e) {
      toast.error("Couldn't save", { description: String(e) });
    }
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{d.id ? `Edit ${d.id}` : "New function"}</CardTitle>
          <CardDescription>
            Write only the term inside the product. The plotter wraps it as{" "}
            <Tex>{String.raw`\left|\prod_{k=2}^{\lfloor x\rfloor} \cdots \right|^{-m}`}</Tex>. Variables: z,
            x, k, \beta, \pi, i.
          </CardDescription>
        </div>
      </CardHeader>
      <CardBody className="flex flex-col gap-3">
        <Field>
          <FieldLabel>Name</FieldLabel>
          <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel>Term (LaTeX)</FieldLabel>
          <Textarea
            className="font-mono text-sm"
            rows={3}
            value={d.latex}
            onChange={(e) => setD({ ...d, latex: e.target.value })}
          />
          <FieldDescription className={check && !check.ok ? "text-bad" : undefined}>
            {check ? (check.ok ? `Compiles to ${check.code}` : check.message) : " "}
          </FieldDescription>
        </Field>
        <div className="rounded-surface border bg-surface-sunken px-3 py-2">
          <Tex block>
            {String.raw`\left|\prod_{k=2}^{\lfloor x\rfloor}` + d.latex + String.raw`\right|^{-m}`}
          </Tex>
        </div>
        <div className="grid max-w-xs grid-cols-2 gap-2">
          <NumberField label="Default m" value={d.m} onChange={(m) => setD({ ...d, m })} />
          <NumberField label="Default β" value={d.beta} onChange={(beta) => setD({ ...d, beta })} />
        </div>
        <div className="flex gap-2">
          <Button onClick={save} disabled={!d.name.trim() || !check?.ok}>
            Save
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
