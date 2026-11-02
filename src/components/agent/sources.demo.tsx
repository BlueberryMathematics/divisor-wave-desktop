import { defineDemo } from "../gallery/types";
import { Citation, type Source, Sources } from "./sources";

const SOURCES: Source[] = [
  {
    title: "Tauri 2.0 documentation",
    url: "https://v2.tauri.app/start/",
    snippet: "Build smaller, faster, and more secure desktop and mobile applications with a web frontend.",
  },
  {
    title: "Base UI components",
    url: "https://base-ui.com/react/overview",
    snippet: "Unstyled UI components for building accessible user interfaces.",
  },
  { title: "Tailwind CSS v4", url: "https://tailwindcss.com/blog/tailwindcss-v4" },
  { title: "OKLCH in CSS", url: "https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl" },
  { title: "Vite guide", url: "https://vite.dev/guide/" },
  { title: "TanStack Router", url: "https://tanstack.com/router/latest" },
];

export default defineDemo({
  name: "Sources",
  description:
    "The pages an answer drew on, as chips with a '+N' for the rest. Citation is the inline [n] that previews its source on hover.",
  category: "Content",
  examples: [
    { title: "Chips", wide: true, render: () => <Sources sources={SOURCES} /> },
    {
      title: "Inline citations",
      wide: true,
      render: () => (
        <p className="text-sm leading-relaxed">
          Tauri uses the system webview instead of bundling a browser
          <Citation index={1} source={SOURCES[0] as Source} />, and Base UI supplies the accessible behavior
          while the styling stays yours
          <Citation index={2} source={SOURCES[1] as Source} />.
        </p>
      ),
    },
  ],
});
