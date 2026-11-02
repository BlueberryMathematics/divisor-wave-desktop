import { defineDemo } from "../gallery/types";
import { ScrollArea } from "./scroll-area";

const ROWS = Array.from({ length: 40 }, (_, i) => `Log line ${i + 1}: request handled in ${(i * 7) % 90}ms`);
const COLS = Array.from({ length: 14 }, (_, i) => `Column ${i + 1}`);

export default defineDemo({
  name: "ScrollArea",
  description:
    "A scrolling region with thin overlay scrollbars that look the same on macOS, Windows and Linux. Give it a fixed height.",
  category: "Layout",
  examples: [
    {
      title: "Vertical, with edge fade",
      render: () => (
        <ScrollArea fade className="h-56 w-full max-w-sm rounded-surface border">
          <div className="flex flex-col gap-1 p-3 font-mono text-xs text-ink-muted">
            {ROWS.map((r) => (
              <div key={r}>{r}</div>
            ))}
          </div>
        </ScrollArea>
      ),
    },
    {
      title: "Both directions",
      render: () => (
        <ScrollArea orientation="both" className="h-40 w-full max-w-sm rounded-surface border">
          <table className="text-left text-xs">
            <thead>
              <tr>
                {COLS.map((c) => (
                  <th key={c} className="px-3 py-2 font-medium whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-ink-muted">
              {ROWS.slice(0, 12).map((r) => (
                <tr key={r} className="border-t">
                  {COLS.map((c) => (
                    <td key={c} className="px-3 py-1.5 whitespace-nowrap">
                      {(r.length * c.length) % 997}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
      ),
    },
  ],
});
