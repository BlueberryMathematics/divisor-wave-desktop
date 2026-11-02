import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { contextTone } from "./context-meter";
import { formatDuration, formatTokens } from "./format";
import { MemoryBar } from "./memory-bar";
import { BranchPicker } from "./message";
import { PromptInput } from "./prompt-input";
import { Reasoning } from "./reasoning";
import { Sources } from "./sources";
import { ToolCall } from "./tool-call";

describe("format", () => {
  it.each([
    [840, "840"],
    [1_234, "1.2k"],
    [12_400, "12.4k"],
    [124_000, "124k"],
    [1_250_000, "1.25M"],
  ])("formatTokens(%d) = %s", (n, out) => expect(formatTokens(n)).toBe(out));

  it.each([
    [400, "under a second"],
    [12_300, "12s"],
    [120_000, "2m"],
    [135_000, "2m 15s"],
  ])("formatDuration(%d) = %s", (ms, out) => expect(formatDuration(ms)).toBe(out));

  it("colors context by how full it is", () => {
    expect(contextTone(0.5)).toBe("ok");
    expect(contextTone(0.7)).toBe("warn");
    expect(contextTone(0.9)).toBe("bad");
  });
});

function Composer(props: { busy?: boolean; onSubmit?: (v: string) => void; onStop?: () => void }) {
  const [value, setValue] = useState("");
  return (
    <PromptInput
      value={value}
      onValueChange={setValue}
      onSubmit={props.onSubmit ?? (() => {})}
      onStop={props.onStop}
      busy={props.busy}
      placeholder="Message"
    />
  );
}

describe("PromptInput", () => {
  it("sends on Enter, adds a line on Shift+Enter, and won't send blank text", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Composer onSubmit={onSubmit} />);
    const box = screen.getByRole("textbox", { name: "Message" });

    await user.click(box);
    await user.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    await user.type(box, "hello{Shift>}{Enter}{/Shift}world");
    expect(box).toHaveValue("hello\nworld");
    await user.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledWith("hello\nworld");
  });

  it("doesn't send while an IME is composing", () => {
    const onSubmit = vi.fn();
    render(<Composer onSubmit={onSubmit} />);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "にほん" } });
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows Stop while busy, and Escape stops too", async () => {
    const user = userEvent.setup();
    const onStop = vi.fn();
    render(<Composer busy onStop={onStop} />);
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    await user.click(screen.getByRole("textbox"));
    await user.keyboard("{Escape}");
    expect(onStop).toHaveBeenCalledTimes(2);
  });
});

describe("ToolCall", () => {
  it("opens itself while it needs approval, can't be closed then, and folds back after", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ToolCall name="run_command" status="approval">
        <span>Allow it?</span>
      </ToolCall>,
    );
    expect(screen.getByText("Allow it?")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /run_command/ }));
    expect(screen.getByText("Allow it?")).toBeVisible();

    rerender(
      <ToolCall name="run_command" status="done">
        <span>Allow it?</span>
      </ToolCall>,
    );
    expect(screen.queryByText("Allow it?")).toBeNull();
    await user.click(screen.getByRole("button", { name: /run_command/ }));
    expect(screen.getByText("Allow it?")).toBeVisible();
  });
});

describe("Reasoning", () => {
  it("is open while streaming, folds when done, and keeps a manual toggle", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Reasoning streaming>thinking hard</Reasoning>);
    expect(screen.getByText("thinking hard")).toBeVisible();
    expect(screen.getByText("Thinking…")).toBeInTheDocument();

    rerender(
      <Reasoning streaming={false} durationMs={12_000}>
        thinking hard
      </Reasoning>,
    );
    expect(screen.getByText("Thought for 12s")).toBeInTheDocument();
    expect(screen.queryByText("thinking hard")).toBeNull();

    await user.click(screen.getByRole("button", { name: /Thought for/ }));
    expect(screen.getByText("thinking hard")).toBeVisible();
  });
});

describe("BranchPicker", () => {
  it("steps between versions and stops at the ends", async () => {
    const user = userEvent.setup();
    const onIndexChange = vi.fn();
    const { rerender } = render(<BranchPicker index={0} count={3} onIndexChange={onIndexChange} />);
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next version" }));
    expect(onIndexChange).toHaveBeenCalledWith(1);
    rerender(<BranchPicker index={2} count={3} onIndexChange={onIndexChange} />);
    expect(screen.getByRole("button", { name: "Next version" })).toBeDisabled();
  });

  it("renders nothing with a single version", () => {
    const { container } = render(<BranchPicker index={0} count={1} onIndexChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Sources", () => {
  it("shows the first few and puts the rest behind +N", () => {
    const sources = Array.from({ length: 6 }, (_, i) => ({
      title: `Page ${i}`,
      url: `https://site${i}.dev/`,
    }));
    render(<Sources sources={sources} max={4} />);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "+2" })).toBeInTheDocument();
  });
});

describe("MemoryBar", () => {
  it("says when the parts don't fit", () => {
    render(
      <MemoryBar
        total={8}
        segments={[
          { label: "Weights", value: 7 },
          { label: "KV cache", value: 2 },
        ]}
      />,
    );
    expect(screen.getByText(/won't fit/)).toBeInTheDocument();
  });
});
