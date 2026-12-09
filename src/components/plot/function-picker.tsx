import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Plus, RotateCw, Search, Trash2 } from "@/components/icons";
import { Tex } from "@/components/tex";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Textarea } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { api, useBackend } from "@/lib/backend";
import {
  type FunctionInfo,
  type PlotType,
  plotTypeInfo,
  type UserFunction,
  type Validation,
  validateLatex,
} from "@/lib/divisor";
import { examplesFor } from "@/lib/examples";
import { type MyFormula, myFormulas, plotPatch } from "@/lib/formula-chat";
import {
  type Collections,
  collections as collectionsApi,
  fetchLabFormula,
  fetchLabFormulas,
  idQuery,
  LAB_ORIGINS,
  type LabFormula,
  type LabOrigin,
  type PlotSource,
} from "@/lib/plot-source";
import { cn } from "@/lib/utils";
import { usePlot } from "@/stores/plot";

const LAB_PAGE = 100;

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Live validation of the Custom source's LaTeX; null while there's nothing to check yet. */
export function useLatexValidation(latex: string, enabled: boolean, plotType: PlotType = "complex") {
  const ready = useBackend((s) => s.status.state === "ready");
  const debounced = useDebounced(latex, 300);
  // θ and φ only parse in the polar types, so a result is for one text under one type.
  const key = `${plotType}\u0000${latex}`;
  const [result, setResult] = useState<{ key: string; v: Validation } | null>(null);
  useEffect(() => {
    if (!enabled || !ready || !debounced.trim()) return;
    let stale = false;
    const k = `${plotType}\u0000${debounced}`;
    validateLatex(debounced, true, plotType).then(
      (v) => !stale && setResult({ key: k, v }),
      (e) => !stale && setResult({ key: k, v: { ok: false, message: String(e), code: "" } }),
    );
    return () => {
      stale = true;
    };
  }, [debounced, enabled, ready, plotType]);
  // A result for older text is stale; report "checking" until the new one lands.
  return {
    validation: result?.key === key ? result.v : null,
    checking: result?.key !== key,
    // The last known dialect, kept while the next check runs so the preview doesn't flicker.
    mode: result?.v.mode,
  };
}

// A listbox driven from the search field above it: arrows move, Enter picks, hover follows the mouse.

interface Row {
  key: string;
  label: ReactNode;
  lead?: ReactNode;
  trail?: ReactNode;
  onDelete?: () => void;
}

function useListNav(rows: Row[], onPick: (key: string) => void, selected: string | null) {
  const [active, setActive] = useState<string | null>(selected);
  const index = rows.findIndex((r) => r.key === active);
  const onKeyDown = (e: KeyboardEvent) => {
    if (!rows.length) return;
    const move = (d: number) => {
      e.preventDefault();
      const next =
        index < 0 ? (d > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, index + d));
      setActive(rows[next]?.key ?? null);
    };
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "PageDown") move(10);
    else if (e.key === "PageUp") move(-10);
    else if (e.key === "Enter" && rows[index]) {
      e.preventDefault();
      onPick(rows[index].key);
    }
  };
  return { active: index >= 0 ? active : null, setActive, onKeyDown };
}

function PickList({
  id,
  rows,
  active,
  selected,
  onActive,
  onPick,
  onEnd,
  empty,
  label,
}: {
  id: string;
  rows: Row[];
  active: string | null;
  selected: string | null;
  onActive: (key: string) => void;
  onPick: (key: string) => void;
  onEnd?: () => void;
  empty: ReactNode;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active)
      box.current?.querySelector(`[data-key="${CSS.escape(active)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div
      ref={box}
      id={id}
      role="listbox"
      aria-label={label}
      className="max-h-72 overflow-y-auto rounded-area border bg-surface p-0.5"
      onScroll={(e) => {
        const el = e.currentTarget;
        if (onEnd && el.scrollTop + el.clientHeight > el.scrollHeight - 80) onEnd();
      }}
    >
      {rows.length === 0 ? (
        <div className="px-2 py-3 text-xs text-ink-muted">{empty}</div>
      ) : (
        rows.map((r) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: keys come from the search field (aria-activedescendant)
          <div
            key={r.key}
            id={`${id}-${r.key}`}
            data-key={r.key}
            role="option"
            aria-selected={r.key === selected}
            tabIndex={-1}
            onMouseMove={() => r.key !== active && onActive(r.key)}
            onClick={() => onPick(r.key)}
            className={cn(
              "flex cursor-default items-center gap-2 rounded-item px-2 py-1 text-xs select-none",
              r.key === active && "bg-accent/12",
              r.key === selected && "font-medium text-accent",
            )}
          >
            {r.lead && <span className="w-9 shrink-0 font-mono text-[11px] text-ink-muted">{r.lead}</span>}
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            {r.trail && <span className="shrink-0 tabular-nums text-ink-muted">{r.trail}</span>}
            {r.onDelete && (
              <button
                type="button"
                aria-label={`Delete ${typeof r.label === "string" ? r.label : "this formula"}`}
                title="Delete"
                className="-my-0.5 shrink-0 rounded p-0.5 text-ink-muted hover:bg-bad/12 hover:text-bad"
                onClick={(e) => {
                  e.stopPropagation();
                  r.onDelete?.();
                }}
              >
                <Trash2 className="size-3" />
              </button>
            )}
          </div>
        ))
      )}
    </div>
  );
}

function SearchField({
  value,
  onChange,
  listId,
  active,
  onKeyDown,
  placeholder,
  busy,
}: {
  value: string;
  onChange: (v: string) => void;
  listId: string;
  active: string | null;
  onKeyDown: (e: KeyboardEvent) => void;
  placeholder: string;
  busy?: boolean;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
      <Input
        size="sm"
        className="pr-7 pl-8"
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={active ? `${listId}-${active}` : undefined}
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {busy && <Spinner size="sm" className="absolute top-1/2 right-2 -translate-y-1/2" />}
    </div>
  );
}

function LibraryList({ functions }: { functions: FunctionInfo[] | null }) {
  const library = usePlot((s) => s.picker.library);
  const pick = usePlot((s) => s.pick);
  const setParams = usePlot((s) => s.set);
  const plotType = usePlot((s) => s.params.plot_type);
  const ready = useBackend((s) => s.status.state === "ready");
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState<MyFormula[]>([]);
  const listId = useId();
  useEffect(() => {
    if (ready) myFormulas.list().then(setSaved, () => {});
  }, [ready]);
  const remove = useCallback(async (f: MyFormula) => {
    try {
      await myFormulas.remove(f.id);
      setSaved((all) => all.filter((x) => x.id !== f.id));
      toast.success(`Deleted "${f.name}"`, {
        action: {
          label: "Undo",
          onClick: () => {
            const { id: _, created: __, ...back } = f;
            myFormulas.add(back).then(
              (again) => setSaved((all) => [...all, again]),
              () => {},
            );
          },
        },
      });
    } catch (e) {
      toast.error("Couldn't delete it", { description: String(e) });
    }
  }, []);
  // Other plot types list their own examples first; the library's functions are terms in z.
  const examples = useMemo(() => examplesFor(plotType ?? "complex"), [plotType]);
  const mine = useMemo(() => saved.filter((f) => f.plot_type === (plotType ?? "complex")), [saved, plotType]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const my = mine
      .filter((f) => !needle || `${f.name} ${f.latex}`.toLowerCase().includes(needle))
      .map((f) => ({
        key: `my:${f.id}`,
        lead: "my",
        label: f.name,
        trail: "saved",
        onDelete: () => remove(f),
      }));
    const ex = examples
      .filter((e) => !needle || `${e.name} ${e.latex}`.toLowerCase().includes(needle))
      .map((e) => ({ key: `ex:${e.id}`, lead: "ex", label: e.name, trail: "example" }));
    const fns = (functions ?? [])
      .filter((f) => !needle || `${f.id} ${f.name} ${f.term}`.toLowerCase().includes(needle))
      .map((f) => ({ key: f.id, lead: f.id, label: f.name, trail: f.user ? "yours" : undefined }));
    return [...my, ...ex, ...fns];
  }, [functions, examples, mine, q, remove]);
  const onPick = (id: string) => {
    const my = id.startsWith("my:") && mine.find((f) => `my:${f.id}` === id);
    if (my) {
      setParams(plotPatch(usePlot.getState().params, my.plot_type, my.region));
      return pick({ source: "custom", custom: my.latex });
    }
    const ex = id.startsWith("ex:") && examples.find((e) => `ex:${e.id}` === id);
    if (!ex) return pick({ source: "library", library: id });
    setParams(plotTypeInfo(ex.plot_type).region);
    pick({ source: "custom", custom: ex.latex });
  };
  const nav = useListNav(rows, onPick, library);
  return (
    <>
      <SearchField
        value={q}
        onChange={setQ}
        listId={listId}
        active={nav.active}
        onKeyDown={nav.onKeyDown}
        placeholder="Search the library"
      />
      <PickList
        id={listId}
        label="Library functions"
        rows={rows}
        active={nav.active}
        selected={library}
        onActive={nav.setActive}
        onPick={onPick}
        empty={functions ? "Nothing matches." : "Loading…"}
      />
    </>
  );
}

const ADD_REPO = "__add";

/** FastAPI errors arrive as `{"detail": "..."}`; show just the sentence. */
function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  try {
    const detail = JSON.parse(msg)?.detail;
    return typeof detail === "string" ? detail : msg;
  } catch {
    return msg;
  }
}
const POLL_MS = 60_000;

/** Which lab repo the Lab list reads. The backend pulls the active one every few minutes. */
function CollectionBar({
  state,
  onChange,
}: {
  state: Collections | null;
  onChange: (c: Collections) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [repo, setRepo] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (call: () => Promise<Collections>, done?: () => void) => {
    setBusy(true);
    try {
      onChange(await call());
      done?.();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (!state) return null;
  const items = state.collections.map((c) => ({ value: c.repo, label: c.repo }));
  const active = state.collections.find((c) => c.repo === state.active);
  const add = () =>
    repo.trim() &&
    run(
      () => collectionsApi.add(repo.trim()),
      () => {
        setAdding(false);
        setRepo("");
      },
    );
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <Select
          items={[...items, { value: ADD_REPO, label: "Add a repo…" }]}
          value={state.active}
          onValueChange={(v) =>
            v === ADD_REPO ? setAdding(true) : run(() => collectionsApi.select(String(v)))
          }
        >
          <SelectTrigger size="sm" className="min-w-0 flex-1" aria-label="Collection" />
          <SelectContent>
            {items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
            <SelectSeparator />
            <SelectItem value={ADD_REPO}>Add a repo…</SelectItem>
          </SelectContent>
        </Select>
        <IconButton
          size="sm"
          label="Pull the latest"
          icon={busy ? <Spinner /> : <RotateCw />}
          disabled={busy}
          onClick={() => run(collectionsApi.pull)}
        />
        {state.active !== state.default && (
          <IconButton
            size="sm"
            label="Remove this collection"
            icon={<Trash2 />}
            disabled={busy}
            onClick={() => run(() => collectionsApi.remove(state.active))}
          />
        )}
      </div>
      {adding && (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Input
            autoFocus
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            placeholder={`${state.admin_owners[0]}/name`}
            aria-label="Repo to add"
            className="h-8 flex-1 text-xs"
          />
          <IconButton size="sm" type="submit" label="Add" icon={<Plus />} disabled={busy || !repo.trim()} />
        </form>
      )}
      {active?.error ? (
        <p className="text-xs text-bad">{active.error}</p>
      ) : (
        active?.pulled && (
          <span className="text-xs text-ink-muted">
            Pulled {new Date(active.pulled).toLocaleTimeString()}
          </span>
        )
      )}
    </div>
  );
}

function LabList() {
  const ready = useBackend((s) => s.status.state === "ready");
  const picked = usePlot((s) => s.picker.lab);
  const pick = usePlot((s) => s.pick);
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const [origins, setOrigins] = useState<LabOrigin[]>([]);
  const [rows, setRows] = useState<LabFormula[]>([]);
  const [byId, setById] = useState<LabFormula | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasOrigin, setHasOrigin] = useState(false);
  const listId = useId();
  const loadingRef = useRef(false);
  const origin = origins.join(",");
  const [cols, setCols] = useState<Collections | null>(null);
  const active = cols?.active;
  const pulled = cols?.collections.find((c) => c.repo === active)?.pulled;
  const repo = cols && active !== cols.default ? active : undefined;

  // Picks up the backend's background pulls, so a push to the collection shows without a click.
  useEffect(() => {
    if (!ready) return;
    let stop = false;
    const load = () =>
      collectionsApi.list().then(
        (c) => !stop && setCols(c),
        () => {},
      );
    void load();
    const t = setInterval(load, POLL_MS);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [ready]);

  const fetchPage = async (offset: number) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const page = await fetchLabFormulas({ q: query, origin, limit: LAB_PAGE, offset });
      setRows((prev) => (offset === 0 ? page : [...prev, ...page]));
      setMore(page.length === LAB_PAGE);
      if (page.some((f) => f.origin !== undefined)) setHasOrigin(true);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch from the top when a filter changes
  useEffect(() => {
    if (ready && active) void fetchPage(0);
  }, [ready, query, origin, active, pulled]);

  // The text search doesn't look at ids, so "1399" or "#1399" also fetches that formula.
  useEffect(() => {
    const id = idQuery(query);
    setById(null);
    if (!ready || !active || id === null) return;
    let stale = false;
    fetchLabFormula(id).then(
      (f) => !stale && setById(f),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [ready, query, active]);

  const all = byId ? [byId, ...rows.filter((r) => r.id !== byId.id)] : rows;
  const formulas = new Map(all.map((f) => [String(f.id), f]));
  const list: Row[] = all.map((f) => ({
    key: String(f.id),
    lead: f.id,
    label: f.name || f.slug,
    trail: f.score == null ? undefined : f.score.toFixed(2),
  }));
  const onPick = (key: string) => {
    const f = formulas.get(key);
    if (f)
      pick({
        source: "lab",
        lab: { id: Number(f.id), name: f.name || f.slug, latex: f.latex, ...(repo ? { repo } : {}) },
      });
  };
  const selected = picked && picked.repo === repo ? String(picked.id) : null;
  const nav = useListNav(list, onPick, selected);
  const preview = formulas.get(nav.active ?? selected ?? "");

  return (
    <>
      <CollectionBar state={cols} onChange={setCols} />
      <SearchField
        value={q}
        onChange={setQ}
        listId={listId}
        active={nav.active}
        onKeyDown={nav.onKeyDown}
        placeholder="Search the lab, or #id"
        busy={loading}
      />
      {hasOrigin && (
        <fieldset className="flex flex-wrap gap-1" aria-label="Origin">
          {LAB_ORIGINS.map((o) => {
            const on = origins.includes(o);
            return (
              <button
                key={o}
                type="button"
                aria-pressed={on}
                onClick={() => setOrigins((prev) => (on ? prev.filter((x) => x !== o) : [...prev, o]))}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-xs outline-none focus-visible:outline-2 focus-visible:outline-accent",
                  on ? "border-accent bg-accent/10 text-accent" : "text-ink-muted hover:text-ink",
                )}
              >
                {o}
              </button>
            );
          })}
        </fieldset>
      )}
      {error ? (
        <p className="text-xs text-bad">{error}</p>
      ) : (
        <PickList
          id={listId}
          label="Lab formulas"
          rows={list}
          active={nav.active}
          selected={selected}
          onActive={nav.setActive}
          onPick={onPick}
          onEnd={more ? () => void fetchPage(rows.length) : undefined}
          empty={loading ? "Loading…" : "No formulas match."}
        />
      )}
      <span className="text-xs text-ink-muted tabular-nums">
        {rows.length.toLocaleString()} loaded{more ? ", scroll for more" : ""}
      </span>
      {preview && (
        <div className="overflow-hidden rounded-area border bg-surface-raised px-2 py-1 text-ink">
          <div className="flex justify-between gap-2 text-xs text-ink-muted">
            <span className="truncate">
              #{preview.id} {preview.family}
            </span>
            {preview.origin && <span>{preview.origin}</span>}
          </div>
          <Tex block className="text-[11px]">
            {preview.latex}
          </Tex>
        </div>
      )}
    </>
  );
}

const SOURCES: { value: PlotSource; label: string }[] = [
  { value: "library", label: "Library" },
  { value: "custom", label: "Custom" },
  { value: "lab", label: "Lab" },
];

/** The inspector half of the picker: the source pill and the Library / Lab lists. */
export function FunctionPicker({ functions }: { functions: FunctionInfo[] | null }) {
  const source = usePlot((s) => s.picker.source);
  const pick = usePlot((s) => s.pick);
  return (
    <>
      <SegmentedControl
        size="sm"
        aria-label="Function source"
        className="w-full"
        value={source}
        onValueChange={(v) => pick({ source: v })}
        options={SOURCES}
      />
      {source === "library" && <LibraryList functions={functions} />}
      {source === "lab" && <LabList />}
      {source === "custom" && (
        <p className="text-xs text-ink-muted">
          Type LaTeX under the formula at the top of the page. A product term in k plots as |∏ term|^(-m) and
          can be saved to your functions; anything else plots as an expression in z.
        </p>
      )}
    </>
  );
}

/** The Custom source's input, shown under the formula card so the card previews it live. */
export function CustomLatexEditor({
  validation,
  checking,
  onRender,
  onSaved,
}: {
  validation: Validation | null;
  checking: boolean;
  onRender: () => void;
  onSaved: (fn: UserFunction) => void;
}) {
  const latex = usePlot((s) => s.picker.custom);
  const pick = usePlot((s) => s.pick);
  const plotType = usePlot((s) => s.params.plot_type);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  // Saved functions are terms in z; one written in θ wouldn't mean the same thing in the complex plane.
  const termOnly = validation?.ok && validation.mode === "term";
  const canSave = termOnly && plotTypeInfo(plotType).value === "complex";

  const save = async () => {
    setSaving(true);
    try {
      const fn = await api<UserFunction>("/api/user-functions", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), latex }),
      });
      toast.success(`Saved as ${fn.id}`, { description: fn.name });
      setName("");
      onSaved(fn);
    } catch (e) {
      toast.error("Couldn't save", { description: String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label="Custom LaTeX"
        value={latex}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        className="min-h-16 font-mono text-xs"
        placeholder={plotTypeInfo(plotType).placeholder}
        onChange={(e) => pick({ source: "custom", custom: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onRender();
          }
        }}
      />
      <p
        role="status"
        className={cn("text-xs", validation && !validation.ok ? "text-bad" : "text-ink-muted")}
      >
        {!latex.trim()
          ? "Type a formula."
          : checking || !validation
            ? "Checking…"
            : validation.ok && termOnly && !canSave
              ? `${validation.message}. Save it as a function from the Complex plane type.`
              : validation.ok && !canSave
                ? `${validation.message}. Only a product term in k can be saved as a function.`
                : validation.message}
      </p>
      {canSave && (
        <div className="flex items-center justify-end gap-2">
          <Input
            size="sm"
            className="w-48"
            placeholder="Name"
            aria-label="Function name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && name.trim() && void save()}
          />
          <Button size="sm" variant="secondary" disabled={!name.trim() || saving} onClick={save}>
            {saving && <Spinner size="sm" />} Save to my functions
          </Button>
        </div>
      )}
    </div>
  );
}
