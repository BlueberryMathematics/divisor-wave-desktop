import { CATEGORIES, type ComponentDemo } from "./types";

export interface RegisteredDemo extends ComponentDemo {
  id: string;
  path: string;
  source: string;
}

const modules = import.meta.glob<{ default: ComponentDemo }>("/src/components/**/*.demo.tsx", {
  eager: true,
});
const sources = import.meta.glob<string>("/src/components/**/*.demo.tsx", {
  eager: true,
  query: "?raw",
  import: "default",
});

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export const demos: RegisteredDemo[] = Object.entries(modules)
  .map(([path, mod]) => ({ ...mod.default, id: slug(mod.default.name), path, source: sources[path] ?? "" }))
  .sort(
    (a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name),
  );
