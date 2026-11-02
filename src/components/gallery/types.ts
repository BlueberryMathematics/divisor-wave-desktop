import type { ReactNode } from "react";

/**
 * The gallery groups components into collections by what you build with them; each collection
 * holds one or more categories. A demo names its category, and that places it.
 */
export const COLLECTIONS = [
  {
    name: "Foundations",
    description: "Controls, display and feedback: the pieces everything else is built from.",
    categories: ["Inputs", "Display", "Feedback"],
  },
  {
    name: "Overlays",
    description: "Things that float above the page: dialogs, menus, popovers, toasts.",
    categories: ["Overlays"],
  },
  {
    name: "Layout & navigation",
    description: "Page structure, panes and ways to move around.",
    categories: ["Layout", "Navigation", "Data"],
  },
  {
    name: "Conversation",
    description: "A chat thread: messages, their actions, and the states a turn goes through.",
    categories: ["Messages"],
  },
  {
    name: "Composer",
    description: "Where the user writes: the prompt box, its toggles, attachments and suggestions.",
    categories: ["Prompt"],
  },
  {
    name: "Agent activity",
    description: "What the agent is doing: thinking, tool calls, approvals and plans.",
    categories: ["Agent"],
  },
  {
    name: "Content",
    description: "What answers are made of: code, sources and callouts.",
    categories: ["Content"],
  },
  {
    name: "Models & usage",
    description: "Picking a model and seeing what it costs: context, speed and memory.",
    categories: ["Models"],
  },
] as const;

export const CATEGORIES = COLLECTIONS.flatMap((c) => c.categories);
export type Category = (typeof COLLECTIONS)[number]["categories"][number];

export interface DemoExample {
  title: string;
  render: () => ReactNode;
  /** Take the full row instead of half of it (layouts, wide tables). */
  wide?: boolean;
}

export interface ComponentDemo {
  name: string;
  description: string;
  category: Category;
  status?: "stable" | "beta";
  examples: DemoExample[];
}

/**
 * Default-export one of these from `<component>.demo.tsx` next to the component and it shows up
 * on the /ui page. No registration needed.
 */
export function defineDemo(demo: ComponentDemo): ComponentDemo {
  return demo;
}
