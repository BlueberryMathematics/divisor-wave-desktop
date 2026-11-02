#!/usr/bin/env node
// One-shot: turns this template into your project, then deletes itself.
//
//   npm run init-project -- --name "My App" [--id my-app] [--identifier com.you.myapp] [--no-backend]
//
// With no flags it asks. Safe to dry-run with --dry-run.

import { execSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const { values: flags } = parseArgs({
  options: {
    name: { type: "string" },
    id: { type: "string" },
    identifier: { type: "string" },
    "no-backend": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    yes: { type: "boolean", short: "y", default: false },
  },
});

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

async function ask() {
  if (flags.name) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  flags.name = (await rl.question("App name (e.g. My App): ")).trim();
  const id = slugify(flags.name);
  flags.id = (await rl.question(`Package id [${id}]: `)).trim() || id;
  const ident = `com.example.${flags.id.replace(/-/g, "")}`;
  flags.identifier = (await rl.question(`Bundle identifier [${ident}]: `)).trim() || ident;
  const py = (await rl.question("Keep the Python backend? [Y/n]: ")).trim().toLowerCase();
  flags["no-backend"] = py === "n" || py === "no";
  rl.close();
}

await ask();
if (!flags.name) throw new Error("--name is required");
const name = flags.name;
const id = flags.id ?? slugify(name);
const identifier = flags.identifier ?? `com.example.${id.replace(/-/g, "")}`;
const crate = id.replace(/-/g, "_");
const noBackend = flags["no-backend"];

if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`id "${id}" must be lowercase letters, digits and dashes`);
if (!/^[a-zA-Z][\w-]*(\.[a-zA-Z][\w-]*)+$/.test(identifier))
  throw new Error(`identifier "${identifier}" must look like com.you.app`);

// Every change is staged first and applied only once all of them succeeded, so a failure
// (a file the template no longer has, a pattern that no longer matches) leaves nothing half-renamed.
const changes = [];
const ops = [];
const edit = (rel, fn) => {
  const path = join(root, rel);
  if (!existsSync(path)) throw new Error(`init-project: ${rel} is missing; has the template drifted?`);
  const before = readFileSync(path, "utf8");
  const after = fn(before);
  if (after === before) throw new Error(`init-project: nothing changed in ${rel}; has the template drifted?`);
  changes.push(`edit   ${rel}`);
  ops.push(() => writeFileSync(path, after));
};
const editJson = (rel, fn) =>
  edit(rel, (text) => {
    const data = JSON.parse(text);
    fn(data);
    return `${JSON.stringify(data, null, 2)}\n`;
  });
const remove = (rel) => {
  if (!existsSync(join(root, rel))) return;
  changes.push(`delete ${rel}`);
  ops.push(() => rmSync(join(root, rel), { recursive: true, force: true }));
};

editJson("package.json", (pkg) => {
  pkg.name = id;
  delete pkg.scripts["init-project"];
  if (noBackend) delete pkg.scripts["dev:backend"];
});
edit("src/app.config.ts", (s) =>
  s
    .replace(/id: "[^"]*"/, `id: ${JSON.stringify(id)}`)
    .replace(/name: "[^"]*"/, `name: ${JSON.stringify(name)}`)
    .replace(/tagline: "[^"]*"/, 'tagline: ""'),
);
edit("index.html", (s) => s.replace(/<title>.*<\/title>/, `<title>${name}</title>`));
editJson("src-tauri/tauri.conf.json", (conf) => {
  conf.productName = name;
  conf.identifier = identifier;
  conf.app.windows[0].title = name;
  if (noBackend) delete conf.bundle.resources;
});
edit("src-tauri/Cargo.toml", (s) =>
  s
    .replace(/^name = "stack-template"$/m, `name = "${id}"`)
    .replace(/^name = "stack_template_lib"$/m, `name = "${crate}_lib"`)
    .replace(/^description = ".*"$/m, `description = ${JSON.stringify(name)}`),
);
edit("src-tauri/src/main.rs", (s) => s.replace("stack_template_lib", `${crate}_lib`));
edit("README.md", (s) => s.replace(/^# .*$/m, `# ${name}`));

if (noBackend) {
  remove("backend");
  remove("src/routes/jobs.tsx");
  edit("src/components/app-shell.tsx", (s) =>
    s.replace(/\n\s*\{ to: "\/jobs".*\},/, "").replace(/\s*Activity,/, ""),
  );
  edit(".github/workflows/ci.yml", (s) => s.replace(/\n\s*# backend:start[\s\S]*?# backend:end\n/, "\n"));
  changes.push("write  .env (VITE_BACKEND=off)");
  ops.push(() => writeFileSync(join(root, ".env"), "VITE_BACKEND=off\n"));
}

remove("scripts/init-project.mjs");
remove("src-tauri/target");

console.log(`\n${flags["dry-run"] ? "Would change" : "Changed"}:\n  ${changes.join("\n  ")}`);
if (flags["dry-run"]) process.exit(0);
for (const op of ops) op();

// Regenerate the route tree (Jobs may be gone) and the lockfiles under their new names.
const run = (cmd) => {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { cwd: root, stdio: "inherit" });
};
if (existsSync(join(root, "node_modules"))) {
  run("npm install --no-audit --no-fund");
  run("npm run build:web");
  // The edits above can leave lines the formatter would wrap differently.
  run("npm run format");
}
if (!noBackend) {
  try {
    run("uv lock --project backend");
  } catch {
    console.warn("uv not found; run `uv lock --project backend` once it's installed.");
  }
}
console.log(`\n${name} is ready. Start it with: npm run dev`);
