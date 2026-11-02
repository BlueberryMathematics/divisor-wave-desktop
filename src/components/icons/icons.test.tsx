import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSettings } from "@/stores/settings";
import * as Icons from ".";
import { ICON_NAMES } from "./table";

describe("icon sets", () => {
  it.each(Icons.ICON_SETS.map((s) => [s.id]))("%s renders every icon as an svg", (id) => {
    act(() => useSettings.getState().setIconSet(id));
    for (const name of ICON_NAMES) {
      // biome-ignore lint/performance/noDynamicNamespaceImportAccess: a test walking every export
      const Icon = Icons[name];
      const { container, unmount } = render(<Icon className="size-4" />);
      expect(container.querySelector("svg"), name).not.toBeNull();
      expect(container.querySelector("svg")?.getAttribute("class"), name).toContain("size-4");
      unmount();
    }
  });

  it("swaps the glyph when the set changes, and a scope overrides it", () => {
    act(() => useSettings.getState().setIconSet("lucide"));
    const { container, rerender } = render(<Icons.Search />);
    const lucide = container.innerHTML;
    act(() => useSettings.getState().setIconSet("phosphor"));
    rerender(<Icons.Search />);
    expect(container.innerHTML).not.toBe(lucide);

    rerender(
      <Icons.IconSetScope setId="lucide">
        <Icons.Search />
      </Icons.IconSetScope>,
    );
    expect(container.innerHTML).toBe(lucide);
    act(() => useSettings.getState().setIconSet("lucide"));
  });
});
