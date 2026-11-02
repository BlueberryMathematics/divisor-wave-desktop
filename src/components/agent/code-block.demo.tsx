import { defineDemo } from "../gallery/types";
import { CodeBlock } from "./code-block";

const SHORT = `export function greet(name: string) {
  return \`Hello, \${name}!\`;
}`;

const LONG = Array.from(
  { length: 40 },
  (_, i) => `  { id: ${i + 1}, label: "Row ${i + 1}", done: ${i % 3 === 0} },`,
).join("\n");

export default defineDemo({
  name: "CodeBlock",
  description:
    "Code with a header, copy, soft-wrap and line numbers. Long blocks start folded. Bring your own highlighter as children; `code` is still what gets copied.",
  category: "Content",
  examples: [
    { title: "Short", wide: true, render: () => <CodeBlock className="w-full" language="ts" code={SHORT} /> },
    {
      title: "Long, with a filename and line numbers",
      wide: true,
      render: () => (
        <CodeBlock
          className="w-full"
          filename="fixtures/rows.ts"
          lineNumbers
          code={`export const rows = [\n${LONG}\n];`}
        />
      ),
    },
  ],
});
