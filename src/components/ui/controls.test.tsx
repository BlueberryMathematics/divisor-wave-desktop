import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./checkbox";
import { Field, FieldError, FieldLabel } from "./field";
import { IconButton } from "./icon-button";
import { Input } from "./input";
import { Radio, RadioGroup } from "./radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger } from "./select";
import { Slider } from "./slider";
import { Switch } from "./switch";

describe("Checkbox", () => {
  it("toggles through its label and reports the change", () => {
    const onChange = vi.fn();
    render(<Checkbox onCheckedChange={onChange}>Sync</Checkbox>);
    const box = screen.getByRole("checkbox", { name: "Sync" });
    expect(box).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByText("Sync"));
    expect(box).toHaveAttribute("aria-checked", "true");
    expect(onChange).toHaveBeenCalledWith(true, expect.anything());
  });

  it("exposes the mixed state", () => {
    render(<Checkbox indeterminate aria-label="All" />);
    expect(screen.getByRole("checkbox", { name: "All" })).toHaveAttribute("aria-checked", "mixed");
  });
});

describe("Switch", () => {
  it("toggles and can be disabled", () => {
    const { rerender } = render(<Switch>Launch at login</Switch>);
    const sw = screen.getByRole("switch", { name: "Launch at login" });
    fireEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");
    rerender(<Switch disabled>Launch at login</Switch>);
    fireEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");
  });
});

describe("RadioGroup", () => {
  it("selects exactly one option", () => {
    render(
      <RadioGroup defaultValue="a" aria-label="Pick">
        <Radio value="a">A</Radio>
        <Radio value="b">B</Radio>
      </RadioGroup>,
    );
    fireEvent.click(screen.getByText("B"));
    expect(screen.getByRole("radio", { name: "B" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "A" })).toHaveAttribute("aria-checked", "false");
  });
});

describe("Slider", () => {
  it("steps with the keyboard", () => {
    const onChange = vi.fn();
    render(<Slider defaultValue={50} step={10} aria-label="Volume" onValueChange={onChange} />);
    const thumb = screen.getByRole("slider");
    act(() => thumb.focus());
    fireEvent.keyDown(thumb, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(60, expect.anything());
  });

  it("renders one thumb per range value", () => {
    render(<Slider defaultValue={[10, 90]} thumbLabels={["Min", "Max"]} />);
    expect(screen.getAllByRole("slider")).toHaveLength(2);
    expect(screen.getByRole("slider", { name: "Max" })).toHaveValue("90");
  });
});

describe("Select", () => {
  it("shows the selected label and picks a new item", async () => {
    const onChange = vi.fn();
    const items = [
      { label: "Fast", value: "fast" },
      { label: "Thorough", value: "thorough" },
    ];
    render(
      <Select items={items} defaultValue="fast" onValueChange={onChange}>
        <SelectTrigger aria-label="Mode" />
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>,
    );
    const user = userEvent.setup();
    const trigger = screen.getByRole("combobox", { name: "Mode" });
    expect(trigger).toHaveTextContent("Fast");
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "Thorough" }));
    await waitFor(() => expect(trigger).toHaveTextContent("Thorough"));
    expect(onChange).toHaveBeenCalledWith("thorough", expect.anything());
  });
});

describe("Field", () => {
  const renderEmail = () =>
    render(
      <Field>
        <FieldLabel>Email</FieldLabel>
        <Input type="email" required />
        <FieldError match="valueMissing">Email is required.</FieldError>
        <FieldError match="typeMismatch">Not an email.</FieldError>
      </Field>,
    );

  it("stays quiet when an untouched required field is tabbed past", async () => {
    const user = userEvent.setup();
    renderEmail();
    await user.click(screen.getByLabelText("Email"));
    await user.tab();
    expect(screen.queryByText("Email is required.")).not.toBeInTheDocument();
  });

  it("shows the matching error on blur once the user has typed", async () => {
    const user = userEvent.setup();
    renderEmail();
    const input = screen.getByLabelText("Email");
    await user.type(input, "nope");
    await user.tab();
    expect(await screen.findByText("Not an email.")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");

    await user.clear(input);
    await user.tab();
    expect(await screen.findByText("Email is required.")).toBeInTheDocument();
  });
});

describe("IconButton", () => {
  it("uses its label as the accessible name and shows it as a tooltip on focus", async () => {
    const user = userEvent.setup();
    render(<IconButton label="Delete" shortcut="mod+backspace" icon={<svg />} />);
    await user.tab();
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
    expect(await screen.findByText("Delete", { selector: "[data-slot=tooltip]" })).toBeInTheDocument();
  });
});
