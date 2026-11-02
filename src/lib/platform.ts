import { isTauri, invoke as tauriInvoke } from "@tauri-apps/api/core";

/** True inside the desktop shell, false when the UI runs in a plain browser (`npm run dev:web`). */
export const inDesktop = isTauri();

export function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inDesktop) return Promise.reject(new Error(`"${cmd}" needs the desktop shell`));
  return tauriInvoke<T>(cmd, args);
}
