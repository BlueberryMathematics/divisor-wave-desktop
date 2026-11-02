# Stack Template

A starting point for desktop apps built from a Rust shell, a React UI and an optional Python backend.
Click **Use this template** on GitHub, run one command to rename it, and start building.

| layer | stack |
|---|---|
| Shell | [Tauri 2](https://tauri.app) (Rust): single-instance, window-state, opener and log plugins |
| UI | React 19, TypeScript 7, Vite 8, Tailwind CSS 4 |
| Routing | TanStack Router with file-based routes and code splitting |
| State | zustand (persisted settings), Dexie on IndexedDB (local data) |
| Components | [Base UI](https://base-ui.com) for behavior and accessibility, styled with cva + tailwind-merge; lucide icons |
| Backend (optional) | Python 3.12, FastAPI on uvicorn, managed by [uv](https://docs.astral.sh/uv/) |
| Quality | Vitest and Testing Library, Biome, clippy and rustfmt, pytest and ruff, GitHub Actions on 3 OSes |

## How it fits together

```mermaid
flowchart LR
  subgraph Shell["Tauri shell (Rust)"]
    S[backend.rs supervisor]
  end
  subgraph UI["Webview (React)"]
    R[routes] --> B[lib/backend.ts]
    R --> D[(Dexie / IndexedDB)]
  end
  subgraph Py["Python backend"]
    F[FastAPI app]
  end
  S -- "spawns via uv run,\nrandom port, token in env" --> F
  S -- "backend://status event\n{url, token}" --> B
  B -- "HTTP + Bearer token\n(SSE for progress)" --> F
  S -. "holds stdin: EOF = exit" .-> F
```

- The shell picks a free port, mints a fresh token on every launch, starts the backend with `uv run`,
  waits for `/api/health`, then sends `{ state: "ready", url, token }` to the UI.
- Every `/api/*` route requires that token, so other local processes can't use the backend.
- The backend reads its stdin and shuts down on EOF. It goes away with the app even if the app
  is force-killed, so there are no orphaned Python processes.
- Long-running work streams progress as Server-Sent Events, read with `fetch` so it can carry the
  auth header (`src/lib/sse.ts`). The Jobs page is the worked example.
- No backend? The app runs without one: delete `backend/` (or use `init-project --no-backend`) and
  the shell reports `disabled`.

## Start a new project

Prerequisites: Node 24+, Rust (stable), [uv](https://docs.astral.sh/uv/) if you keep the backend,
and the [Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```bash
npm install
```

```bash
npm run init-project -- --name "My App" --identifier com.you.myapp
```

`init-project` renames the npm package, the Cargo crate, the window title, the bundle identifier and
the app config, regenerates the lockfiles, and then deletes itself. Add `--no-backend` for a
frontend-only app, `--dry-run` to see what would change, or leave out the flags to be prompted.

```bash
npm run dev
```

## Scripts

| command | does |
|---|---|
| `npm run dev` | desktop app with hot reload (starts Vite and the backend for you) |
| `npm run dev:web` | UI only in a browser at http://localhost:1420, no Tauri APIs |
| `npm run dev:backend` | backend alone on :8787 with token `dev`, for `dev:web` |
| `npm run build` | release installers into `src-tauri/target/release/bundle/` |
| `npm run check` | typecheck, lint and frontend tests |
| `cargo test` / `cargo clippy` | in `src-tauri/` |
| `uv run pytest` / `uv run ruff check .` | in `backend/` |

## Layout

```
src/                     React app
  routes/                one file per page (TanStack file routes; routeTree.gen.ts is generated)
  components/ui/         the component library (+ a .demo.tsx for each), styles.ts for shared looks
  components/gallery/    demo format and the registry behind the /ui page
  lib/backend.ts         backend status store + authenticated api() / apiFetch()
  lib/db.ts              Dexie schema
  lib/sse.ts             streaming SSE reader
  stores/settings.ts     persisted user settings
  theme/                 palettes, styles and the token engine (theme.css)
  app.config.ts          app name and id (set by init-project)
src-tauri/
  src/lib.rs             plugins, commands, app lifecycle
  src/backend.rs         backend supervisor
  capabilities/          what the webview is allowed to call
  tauri.conf.json        window, CSP, bundle
backend/
  src/app_backend/       FastAPI app, auth, jobs, system info
  tests/
```

## Adding things

- **A page:** add `src/routes/reports.tsx` exporting `Route = createFileRoute("/reports")(...)`.
  The route tree regenerates while `npm run dev` runs. Add it to `NAV` in
  `src/components/app-shell.tsx`.
- **A backend endpoint:** add it to the `api` router in `backend/src/app_backend/app.py` (it inherits
  the token check), then call it with `api<T>("/api/...")` from the UI.
- **A Rust command:** write a `#[tauri::command]`, register it in `generate_handler!` in `lib.rs`,
  and call it with `invoke()` from `src/lib/platform.ts`.
- **A Tauri plugin:** `cargo add` it, `.plugin(...)` it in `lib.rs`, and add its permission to
  `src-tauri/capabilities/`.
- **Local data:** add a table to `db.version(N).stores(...)` in `src/lib/db.ts`, bumping the
  version for each schema change.
- **A UI component:** put it in `src/components/ui/` and add a `<name>.demo.tsx` next to it that
  default-exports `defineDemo({...})`. It shows up on the **Components** page (`/ui`, dev builds
  only) with no registration step. Set `wide: true` on an example that needs the full row. The test suite fails for any component without a demo, and it
  renders every demo example, so the demos double as smoke tests.
- **A color theme or a style:** see [Themes](#themes).
- **A keyboard shortcut:** add it to `SHORTCUTS` in `src/lib/shortcuts.ts` (Mac and
  Windows/Linux combos) and handle it in `components/shortcuts.tsx`. ⌘/ (Ctrl+/) lists them all. A
  page opts into ⌘N and ⌘F by tagging an element `data-shortcut="new"` or `"find"`.
- **A right-hand panel:** render `<Inspector>` from a page (Notes does); the shell shows it and
  ⌥⌘I (Ctrl+Alt+B) toggles it.
- **An icon:** import it from `@/components/icons`, never from an icon library directly, so the
  icon set picked in Settings applies. A new one is a row in `src/components/icons/table.ts`
  naming its glyph in each set (Lucide, Phosphor, Tabler, Iconoir).

## Themes

Appearance is three independent settings, picked in **Settings** or from the **Theme** button on
the Components page, and written onto `<html>` by `src/theme/apply.ts`:

| axis | values | where it lives |
|---|---|---|
| color theme | 20 palettes (Blueberry, Mint, Bamboo, ...) plus a Custom one with sliders | `src/theme/palettes.ts` |
| style | Classic, Glass, Minimal | `data-style` blocks in `src/theme/theme.css`, listed in `src/theme/styles.ts` |
| mode | light, dark, system | the `.dark` class |

Components only use semantic names: colors (`bg-surface-raised`, `text-ink-muted`, `bg-accent`),
corners (`rounded-control`, `rounded-field`, `rounded-surface`, `rounded-popup`, `rounded-modal`...),
depth (`shadow-control`, `shadow-surface`, `shadow-popover`) and the `material`, `scrim` and
`pop` utilities. Never hard-code `rounded-lg` or a color in a component, or it stops following
the style.

- **Add a palette:** one entry in `PALETTES`. A hue, a chroma and a second hue are enough; every
  surface, line and text color is derived from them in OKLCH. `npm test` fails if white text on
  the accent drops below 4.5:1, so lower `lightL` (or set `inkOnAccent: "dark"` for a bright
  accent like Lemon) until it passes.
- **Add a style:** a `[data-style="name"]` block in `theme.css` that overrides the `--r-*`
  corners, `--sh-*` shadows, `--material-filter` and the `--pop-*` motion variables (plus
  `:not(.dark)` / `.dark` blocks if it changes surface colors), and an entry in `STYLES`.

Performance rules the styles follow: popups animate only `scale` and `opacity`, and
`backdrop-filter` is used only on chrome (sidebar, popups, dialogs, toasts, toolbars), never on
cards or list rows, since every blurred element costs a GPU pass per frame.

## Backend environment

| variable | effect |
|---|---|
| `APP_BACKEND=off` | the shell never starts the backend |
| `APP_BACKEND_DIR` | run the backend from another directory |
| `APP_UV` | path to `uv` if it isn't on `PATH` or in the usual install spots |
| `APP_ALLOWED_ORIGINS` | extra CORS origins, comma separated |
| `VITE_BACKEND=off` | the UI never looks for a backend (`init-project --no-backend` sets this) |
| `VITE_BACKEND_URL`, `VITE_BACKEND_TOKEN` | where `dev:web` finds the backend |

In release builds the backend source ships as a bundle resource. On first launch `uv` creates its
virtualenv in the app data directory, which needs `uv` on the user's machine. To ship without that
requirement, freeze the backend (PyInstaller or Nuitka) and point `resolve_launch` in `backend.rs`
at the binary.

## Releasing

Bump `version` in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then push
a `v*` tag. `.github/workflows/release.yml` builds macOS (arm64 and x64), Windows and Linux
installers into a draft GitHub release. Code signing and the updater are left for you to set up
per project.
