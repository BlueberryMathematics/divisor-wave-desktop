import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { apiFetch } from "@/lib/backend";
import type { ChatContext, ChatWidget } from "@/lib/formula-chat";
import type { RunEngine } from "@/lib/lab";
import { readSse } from "@/lib/sse";

export interface ChatTool {
  id: string;
  name: string;
  args: unknown;
  status: "running" | "done" | "error";
  result?: string;
}

export type ChatPart =
  | { kind: "text"; text: string }
  | { kind: "tool"; tool: ChatTool }
  | { kind: "widget"; widget: ChatWidget };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  /** The plain text sent back to the backend as history. */
  content: string;
  /** Assistant turns only: text and tool calls in the order they arrived. */
  parts: ChatPart[];
  state: "streaming" | "done" | "error" | "stopped";
  error?: string;
  engine?: RunEngine;
}

interface Store {
  engine: RunEngine;
  messages: ChatMessage[];
  sessionId: string | null;
  /** The plot the chat was opened from; sent with every turn so the agent makes formulas for it. */
  context: ChatContext | null;
  setContext: (context: ChatContext | null) => void;
  setEngine: (engine: RunEngine) => void;
  send: (text: string) => Promise<void>;
  stop: () => void;
  reset: () => void;
}

let controller: AbortController | null = null;
const uid = () => Math.random().toString(36).slice(2, 10);

const textOf = (parts: ChatPart[]) =>
  parts
    .filter((p): p is Extract<ChatPart, { kind: "text" }> => p.kind === "text")
    .map((p) => p.text)
    .join("");

/** Applies one stream event to the assistant turn being written. */
export function applyChatEvent(msg: ChatMessage, event: string, data: Record<string, unknown>): ChatMessage {
  switch (event) {
    case "delta": {
      const text = String(data.text ?? "");
      const parts = [...msg.parts];
      const last = parts[parts.length - 1];
      if (last?.kind === "text") parts[parts.length - 1] = { kind: "text", text: last.text + text };
      else parts.push({ kind: "text", text });
      return { ...msg, parts, content: textOf(parts) };
    }
    case "tool": {
      const tool = data as unknown as ChatTool;
      const i = msg.parts.findIndex((p) => p.kind === "tool" && p.tool.id === tool.id);
      const parts = [...msg.parts];
      if (i === -1) parts.push({ kind: "tool", tool });
      else {
        const prev = (parts[i] as Extract<ChatPart, { kind: "tool" }>).tool;
        parts[i] = { kind: "tool", tool: { ...prev, ...tool } };
      }
      return { ...msg, parts };
    }
    case "widget": {
      const widget = data as unknown as ChatWidget;
      return { ...msg, parts: [...msg.parts, { kind: "widget", widget }] };
    }
    case "end": {
      const content = typeof data.content === "string" ? data.content : msg.content;
      // Backends that never streamed deltas send the whole answer here.
      const parts = textOf(msg.parts).trim()
        ? msg.parts
        : [...msg.parts, { kind: "text" as const, text: content }];
      return { ...msg, parts, content: content || textOf(parts), state: "done" };
    }
    case "error":
      return { ...msg, state: "error", error: String(data.message ?? "Unknown error") };
    default:
      return msg;
  }
}

/** The lab chat: one conversation, kept in localStorage. */
export const useLabChat = create<Store>()(
  persist(
    (set, get) => ({
      engine: "claude",
      messages: [],
      sessionId: null,
      context: null,
      setContext: (context) => set({ context }),
      setEngine: (engine) => set({ engine }),
      reset: () => {
        get().stop();
        set({ messages: [], sessionId: null });
      },
      stop: () => {
        controller?.abort();
        controller = null;
        set((s) => ({
          messages: s.messages.map((m) => (m.state === "streaming" ? { ...m, state: "stopped" } : m)),
        }));
      },
      send: async (text) => {
        const { engine, sessionId, messages, context } = get();
        const user: ChatMessage = { id: uid(), role: "user", content: text, parts: [], state: "done" };
        const reply: ChatMessage = {
          id: uid(),
          role: "assistant",
          content: "",
          parts: [],
          state: "streaming",
          engine,
        };
        const history = [...messages, user]
          .filter((m) => m.content.trim())
          .map((m) => ({ role: m.role, content: m.content }));
        set({ messages: [...messages, user, reply] });

        const update = (fn: (m: ChatMessage) => ChatMessage) =>
          set((s) => ({ messages: s.messages.map((m) => (m.id === reply.id ? fn(m) : m)) }));

        controller?.abort();
        const ctrl = new AbortController();
        controller = ctrl;
        try {
          const res = await apiFetch("/api/lab/chat", {
            method: "POST",
            body: JSON.stringify({
              engine,
              messages: history,
              ...(context ? { context } : {}),
              ...(engine === "claude" && sessionId ? { session_id: sessionId } : {}),
            }),
            signal: ctrl.signal,
          });
          for await (const ev of readSse(res, ctrl.signal)) {
            let data: Record<string, unknown> = {};
            try {
              data = JSON.parse(ev.data);
            } catch {
              data = { text: ev.data };
            }
            update((m) => applyChatEvent(m, ev.event, data));
            if (ev.event === "end") {
              if (typeof data.session_id === "string" && data.session_id) set({ sessionId: data.session_id });
              break;
            }
            if (ev.event === "error") break;
          }
          update((m) => (m.state === "streaming" ? { ...m, state: "done" } : m));
        } catch (e) {
          if (!ctrl.signal.aborted) update((m) => ({ ...m, state: "error", error: String(e) }));
        } finally {
          if (controller === ctrl) controller = null;
        }
      },
    }),
    {
      name: "lab-chat",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        engine: s.engine,
        messages: s.messages,
        sessionId: s.sessionId,
        context: s.context,
      }),
      // A turn that was streaming when the page closed won't resume.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Store>;
        return {
          ...current,
          ...p,
          messages: (p.messages ?? []).map((m) => (m.state === "streaming" ? { ...m, state: "stopped" } : m)),
        };
      },
    },
  ),
);
