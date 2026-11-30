import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { inDesktop, invoke } from "./platform";

/** Mirrors `BackendStatus` in src-tauri/src/backend.rs. */
export type BackendStatus =
  | { state: "disabled" }
  | { state: "starting" }
  | { state: "ready"; url: string; token: string }
  | { state: "failed"; message: string }
  | { state: "stopped" };

interface BackendStore {
  status: BackendStatus;
  set: (status: BackendStatus) => void;
}

export const useBackend = create<BackendStore>((set) => ({
  status: { state: "starting" },
  set: (status) => set({ status }),
}));

// Browser mode talks to a backend you started yourself (`npm run dev:backend`).
const WEB_URL = import.meta.env.VITE_BACKEND_URL ?? "http://127.0.0.1:8787";
const WEB_TOKEN = import.meta.env.VITE_BACKEND_TOKEN ?? "dev";

let started = false;

/** Starts tracking backend status. Safe to call more than once. */
export async function connectBackend(): Promise<void> {
  if (started) return;
  started = true;
  const { set } = useBackend.getState();

  if (import.meta.env.VITE_BACKEND === "off") {
    set({ state: "disabled" });
    return;
  }

  if (inDesktop) {
    await listen<BackendStatus>("backend://status", (e) => set(e.payload));
    set(await invoke<BackendStatus>("backend_status"));
    return;
  }

  const probe = async () => {
    try {
      const res = await fetch(`${WEB_URL}/api/health`, { signal: AbortSignal.timeout(2000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      set({ state: "ready", url: WEB_URL, token: WEB_TOKEN });
    } catch {
      set({ state: "failed", message: `No backend at ${WEB_URL}. Run \`npm run dev:backend\`.` });
    }
  };
  await probe();
  setInterval(() => {
    if (useBackend.getState().status.state !== "ready") void probe();
  }, 3000);
}

export function restartBackend(): Promise<void> {
  return invoke("backend_restart");
}

export function backendLogs(): Promise<string[]> {
  return invoke<string[]>("backend_logs");
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Authenticated fetch against the backend. Throws if it isn't ready yet. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { status } = useBackend.getState();
  if (status.state !== "ready") throw new ApiError(0, `Backend is ${status.state}`);
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${status.token}`);
  // FormData sets its own multipart boundary.
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  const res = await fetch(`${status.url}${path}`, { ...init, headers });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new ApiError(res.status, detail || res.statusText);
  }
  return res;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  return (res.status === 204 ? undefined : await res.json()) as T;
}
