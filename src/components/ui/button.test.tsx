import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("defaults to type=button and merges classes", () => {
    const onClick = vi.fn();
    render(
      <Button className="w-full" onClick={onClick}>
        Save
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toHaveAttribute("type", "button");
    expect(btn.className).toContain("w-full");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
