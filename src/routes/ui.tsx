import { createFileRoute, notFound } from "@tanstack/react-router";
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AppearancePanel, ModePicker } from "@/components/appearance-picker";
import { demos, type RegisteredDemo } from "@/components/gallery/registry";
import { COLLECTIONS } from "@/components/gallery/types";
import { Code2, Paintbrush, Search } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ui")({
  // A dev tool: release builds don't ship the gallery.
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: Gallery,
});

function Gallery() {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return demos;
    return demos.filter((d) => `${d.name} ${d.description} ${d.category}`.toLowerCase().includes(q));
  }, [query]);

  // Highlight the index entry for whichever section is at the top of the viewport.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-observe when the filter changes which sections exist
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    // Callbacks only report sections whose visibility changed, so track the full visible set.
    const visibleIds = new Set<string>();
    const sections = [...root.querySelectorAll<HTMLElement>("section[id]")];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visibleIds.add(e.target.id);
          else visibleIds.delete(e.target.id);
        }
        const first = sections.find((el) => visibleIds.has(el.id));
        if (first) setActive(first.id);
      },
      { root, rootMargin: "-56px 0px -60% 0px" },
    );
    for (const el of sections) observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    // Sections off screen are sized by estimate (content-visibility), so the smooth scroll can
    // land a little off once they render. Snap to the real position when it settles.
    scroller.current?.addEventListener("scrollend", () => el?.scrollIntoView({ block: "start" }), {
      once: true,
    });
    setActive(id);
  };

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r">
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-baseline justify-between">
            <h1 className="text-base font-semibold">Components</h1>
            <span className="text-xs text-ink-muted">{demos.length}</span>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-ink-muted" />
            <Input
              data-shortcut="find"
              className="pl-8"
              placeholder="Filter"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter components"
            />
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-4">
          {COLLECTIONS.map((collection) => {
            const inCollection = visible.filter((d) =>
              (collection.categories as readonly string[]).includes(d.category),
            );
            if (inCollection.length === 0) return null;
            return (
              <div key={collection.name} className="mb-4">
                <div className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ink uppercase">
                  {collection.name}
                </div>
                {collection.categories.map((category) => {
                  const items = inCollection.filter((d) => d.category === category);
                  if (items.length === 0) return null;
                  return (
                    <div key={category} className="mb-2">
                      {collection.categories.length > 1 && (
                        <div className="px-2 py-1 text-xs text-ink-muted">{category}</div>
                      )}
                      {items.map((d) => (
                        <button
                          type="button"
                          key={d.id}
                          onClick={() => jump(d.id)}
                          className={cn(
                            "flex w-full items-center rounded-item px-2 py-1.5 text-left text-sm hover:bg-surface-sunken",
                            active === d.id && "bg-surface-sunken font-medium",
                          )}
                        >
                          {d.name}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      <div ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-surface/85 px-8 py-3 backdrop-blur">
          <p className="text-sm text-ink-muted">
            Every <code className="font-mono text-ink">*.demo.tsx</code> under{" "}
            <code className="font-mono text-ink">src/components</code> shows up here.
          </p>
          <ThemeSwitch />
        </header>
        <div className="flex flex-col gap-12 px-8 py-8">
          {visible.length === 0 ? (
            <p className="text-sm text-ink-muted">Nothing matches “{query}”.</p>
          ) : (
            COLLECTIONS.map((collection) => {
              const items = visible.filter((d) =>
                (collection.categories as readonly string[]).includes(d.category),
              );
              if (items.length === 0) return null;
              return (
                <div key={collection.name} className="flex flex-col gap-12">
                  <header className="flex flex-col gap-1 border-b pb-4">
                    <h2 className="text-2xl font-semibold tracking-tight">{collection.name}</h2>
                    <p className="text-sm text-ink-muted">{collection.description}</p>
                  </header>
                  {items.map((demo) => (
                    <DemoSection key={demo.id} demo={demo} />
                  ))}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function ThemeSwitch() {
  return (
    <div className="flex items-center gap-2">
      <ModePicker compact />
      <Popover>
        <PopoverTrigger render={<Button variant="secondary" size="sm" />}>
          <Paintbrush /> Theme
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="max-h-[min(var(--available-height),40rem)] w-[26rem] overflow-y-auto p-4"
        >
          <AppearancePanel compact />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function DemoSection({ demo }: { demo: RegisteredDemo }) {
  const [showCode, setShowCode] = useState(false);
  return (
    <section
      id={demo.id}
      className="scroll-mt-16 [contain-intrinsic-size:auto_560px] [content-visibility:auto]"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight">{demo.name}</h2>
            <Badge>{demo.category}</Badge>
            {demo.status === "beta" && <Badge tone="warn">beta</Badge>}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">{demo.description}</p>
          <p className="mt-1 font-mono text-xs text-ink-muted/80">{demo.path.replace(/^\//, "")}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setShowCode((v) => !v)} aria-pressed={showCode}>
          <Code2 /> {showCode ? "Hide code" : "Code"}
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {demo.examples.map((example) => (
          <figure
            key={example.title}
            className={cn("overflow-hidden rounded-surface border", example.wide && "lg:col-span-2")}
          >
            <figcaption className="border-b bg-surface-sunken px-4 py-2 text-xs font-medium text-ink-muted">
              {example.title}
            </figcaption>
            <div className="flex min-h-28 flex-wrap items-center gap-3 bg-surface-raised p-6">
              <ExampleBoundary>{example.render()}</ExampleBoundary>
            </div>
          </figure>
        ))}
      </div>
      {showCode && (
        <pre className="mt-4 max-h-[28rem] overflow-auto rounded-surface border bg-surface-sunken p-4 font-mono text-xs leading-relaxed">
          {demo.source}
        </pre>
      )}
    </section>
  );
}

/** One broken demo shouldn't blank the whole gallery. */
class ExampleBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <p className="font-mono text-xs text-bad">Demo crashed: {this.state.error.message}</p>;
    }
    return this.props.children;
  }
}
