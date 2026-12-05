import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Page } from "@/components/app-shell";
import { Search } from "@/components/icons";
import { DerivePanel } from "@/components/identities/derive-panel";
import { DuplicatesPanel } from "@/components/identities/duplicates-panel";
import { FamilyTree } from "@/components/identities/family-tree";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useBackend } from "@/lib/backend";
import { useDebounced } from "@/lib/debounce";
import {
  fmtError,
  IDENTITY_ORIGINS,
  type IdentityList,
  identities,
  STATUSES,
  statusTone,
} from "@/lib/identities";

const ALL = "__all";
const SORTS: Record<string, string> = {
  paper: "Paper order",
  family: "By family",
  status: "By status",
  origin: "By origin",
  name: "By name",
};

type View = "catalogue" | "families" | "duplicates" | "derive";
const VIEWS: View[] = ["catalogue", "families", "duplicates", "derive"];

interface IdentitiesSearch {
  view?: View;
  family?: string;
  sort?: string;
  dups?: "hide";
  status?: string;
  origin?: string;
  tag?: string;
}

export const Route = createFileRoute("/identities/")({
  component: IdentitiesPage,
  validateSearch: (s: Record<string, unknown>): IdentitiesSearch => ({
    ...(VIEWS.includes(s.view as View) && s.view !== "catalogue" ? { view: s.view as View } : {}),
    ...(typeof s.family === "string" && s.family ? { family: s.family } : {}),
    ...(typeof s.sort === "string" && s.sort ? { sort: s.sort } : {}),
    ...(s.dups === "hide" ? { dups: "hide" as const } : {}),
    ...(typeof s.status === "string" && s.status ? { status: s.status } : {}),
    ...(typeof s.origin === "string" && s.origin ? { origin: s.origin } : {}),
    ...(typeof s.tag === "string" && s.tag ? { tag: s.tag } : {}),
  }),
});

function IdentitiesPage() {
  const ready = useBackend((s) => s.status.state === "ready");
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const [data, setData] = useState<IdentityList | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState(0);
  const view: View = search.view ?? "catalogue";
  const set = (k: keyof IdentitiesSearch) => (v: unknown) =>
    void navigate({
      search: (s) => ({ ...s, [k]: v === ALL || !v ? undefined : (v as string) }),
      replace: true,
    });

  // biome-ignore lint/correctness/useExhaustiveDependencies: bump refetches after the Derive tab keeps something
  useEffect(() => {
    if (!ready) return;
    let live = true;
    setLoading(true);
    identities
      .list({
        q: query.trim() || undefined,
        status: search.status,
        origin: search.origin,
        tag: search.tag,
        family: search.family,
        sort: search.sort,
        hideDuplicates: search.dups === "hide",
      })
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
      })
      .catch((e) => live && setError(String(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [ready, query, search.status, search.origin, search.tag, search.family, search.sort, search.dups, bump]);

  const statusItems = useMemo(
    () => ({ [ALL]: "Any status", ...Object.fromEntries(STATUSES.map((s) => [s, s])) }),
    [],
  );
  const originItems = useMemo(
    () => ({ [ALL]: "Any origin", ...Object.fromEntries(IDENTITY_ORIGINS.map((o) => [o, o])) }),
    [],
  );
  const familyItems = useMemo(
    () => ({
      [ALL]: "Any family",
      ...Object.fromEntries((data?.families ?? []).map((f) => [f.family, `${f.label} (${f.n})`])),
    }),
    [data?.families],
  );
  const tagItems = useMemo(
    () => ({ [ALL]: "Any tag", ...Object.fromEntries((data?.tags ?? []).map((t) => [t, t])) }),
    [data?.tags],
  );

  return (
    <Page
      title="Identities"
      description="Every identity in the paper plus the classical ones it leans on, each checked numerically with mpmath."
      actions={
        <SegmentedControl
          aria-label="View"
          size="sm"
          value={view}
          onValueChange={(v) => set("view")(v === "catalogue" ? ALL : v)}
          options={[
            { value: "catalogue", label: "Catalogue" },
            { value: "families", label: "Families" },
            { value: "duplicates", label: "Duplicates" },
            { value: "derive", label: "Derive" },
          ]}
        />
      }
    >
      {view === "derive" ? (
        <DerivePanel onKept={() => setBump((b) => b + 1)} />
      ) : view === "duplicates" ? (
        <DuplicatesPanel onChange={() => setBump((b) => b + 1)} />
      ) : view === "families" ? (
        <FamilyTree />
      ) : (
        <>
          {data && (
            <div className="flex flex-wrap gap-2 text-sm">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => set("status")(search.status === s ? ALL : s)}
                  className="rounded-full"
                  aria-pressed={search.status === s}
                >
                  <Badge
                    tone={statusTone(s)}
                    className={search.status === s ? "ring-2 ring-current" : undefined}
                  >
                    {data.counts[s] ?? 0} {s}
                  </Badge>
                </button>
              ))}
              <span className="text-ink-muted">of {data.total}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-muted" />
              <Input
                size="sm"
                className="pl-8"
                placeholder="Search name, LaTeX, section, notes…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Search identities"
              />
            </div>
            <Select items={statusItems} value={search.status ?? ALL} onValueChange={set("status")}>
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Status" />
              <SelectContent>
                {Object.entries(statusItems).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select items={originItems} value={search.origin ?? ALL} onValueChange={set("origin")}>
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Origin" />
              <SelectContent>
                {Object.entries(originItems).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select items={tagItems} value={search.tag ?? ALL} onValueChange={set("tag")}>
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Tag" />
              <SelectContent>
                {Object.entries(tagItems).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select items={familyItems} value={search.family ?? ALL} onValueChange={set("family")}>
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Family" />
              <SelectContent>
                {Object.entries(familyItems).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              items={SORTS}
              value={search.sort ?? "paper"}
              onValueChange={(v) => set("sort")(v === "paper" ? ALL : v)}
            >
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Sort" />
              <SelectContent>
                {Object.entries(SORTS).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Checkbox checked={search.dups === "hide"} onCheckedChange={(c) => set("dups")(c ? "hide" : ALL)}>
              Hide merged duplicates
            </Checkbox>
            {loading && <Spinner size="sm" />}
          </div>

          {error && <Callout tone="bad">{error}</Callout>}

          <Card className="overflow-hidden">
            {data && data.items.length === 0 ? (
              <EmptyState
                className="m-4"
                title="No identities"
                description="Nothing matches these filters."
              />
            ) : (
              <ul className="divide-y">
                {data?.items.map((i) => (
                  <li key={i.id}>
                    <Link
                      to="/identities/$identityId"
                      params={{ identityId: i.id }}
                      className="flex flex-col gap-1.5 px-4 py-3 hover:bg-surface-sunken"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{i.name}</span>
                        <Badge tone={statusTone(i.status)}>{i.status}</Badge>
                        {i.duplicate_of && <Badge tone="neutral">duplicate of {i.duplicate_of}</Badge>}
                        {i.queued && <Badge tone="neutral">queued</Badge>}
                        {i.status !== "definition" && i.max_error != null && (
                          <span className="text-xs text-ink-muted tabular-nums">
                            err {fmtError(i.max_error)}
                          </span>
                        )}
                        <span className="ml-auto text-xs text-ink-muted">
                          {i.origin}
                          {i.page != null && ` · p. ${i.page_approx ? "~" : ""}${i.page}`}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <Tex>{`${i.lhs} ${i.kind === "definition" ? ":=" : "="} ${i.rhs}`}</Tex>
                      </div>
                      {i.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {i.tags.map((t) => (
                            <Badge key={t}>{t}</Badge>
                          ))}
                        </div>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </Page>
  );
}
