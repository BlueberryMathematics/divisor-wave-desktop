import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { inlineMarkdown } from "./lab-bits";

const html = (text: string) => render(<p>{inlineMarkdown(text)}</p>).container.innerHTML;

describe("inlineMarkdown", () => {
  it("renders bold, italic, code and bullets", () => {
    expect(html("- **Viète spring:** spikes at *even* θ, see `lab top`")).toBe(
      "<p>• <strong>Viète spring:</strong> spikes at <em>even</em> θ, see " +
        '<code class="rounded bg-surface-sunken px-1 font-mono text-[0.9em]">lab top</code></p>',
    );
  });
  it("leaves lone stars and products alone", () => {
    expect(html("2 * 3 * 4 and a*b")).toBe("<p>2 * 3 * 4 and a*b</p>");
  });
});
