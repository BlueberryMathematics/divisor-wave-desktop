import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Accordion, AccordionItem, AccordionPanel, AccordionTrigger } from "./accordion";
import { EmptyState } from "./empty-state";
import { PageHeader } from "./page-header";
import { ResizableGroup, ResizableHandle, ResizablePanel } from "./resizable";
import { Sidebar, SidebarContent, SidebarGroup, SidebarItem } from "./sidebar";
import { Tab, Tabs, TabsList, TabsPanel } from "./tabs";
import { Toolbar, ToolbarButton } from "./toolbar";

describe("Tabs", () => {
  it("switches panels with arrow keys; disabled tabs stay discoverable but can't be selected", async () => {
    const user = userEvent.setup();
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <Tab value="a">A</Tab>
          <Tab value="b" disabled>
            B
          </Tab>
          <Tab value="c">C</Tab>
        </TabsList>
        <TabsPanel value="a">Panel A</TabsPanel>
        <TabsPanel value="c">Panel C</TabsPanel>
      </Tabs>,
    );
    expect(screen.getByText("Panel A")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "A" }));
    await user.keyboard("{ArrowRight}");
    const disabled = screen.getByRole("tab", { name: "B" });
    expect(disabled).toHaveFocus();
    expect(disabled).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    expect(disabled).toHaveAttribute("aria-selected", "false");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "C" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "C" })).toHaveAttribute("aria-selected", "true"),
    );
    expect(screen.getByText("Panel C")).toBeVisible();
  });
});

describe("Accordion", () => {
  const items = (
    <>
      <AccordionItem value="1">
        <AccordionTrigger>First</AccordionTrigger>
        <AccordionPanel>One</AccordionPanel>
      </AccordionItem>
      <AccordionItem value="2">
        <AccordionTrigger>Second</AccordionTrigger>
        <AccordionPanel>Two</AccordionPanel>
      </AccordionItem>
    </>
  );

  it("keeps one section open by default", async () => {
    const user = userEvent.setup();
    render(<Accordion>{items}</Accordion>);
    const first = screen.getByRole("button", { name: "First" });
    const second = screen.getByRole("button", { name: "Second" });
    await user.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    await user.click(second);
    expect(second).toHaveAttribute("aria-expanded", "true");
    expect(first).toHaveAttribute("aria-expanded", "false");
  });

  it("allows several open with `multiple`", async () => {
    const user = userEvent.setup();
    render(<Accordion multiple>{items}</Accordion>);
    await user.click(screen.getByRole("button", { name: "First" }));
    await user.click(screen.getByRole("button", { name: "Second" }));
    expect(screen.getByRole("button", { name: "First" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Second" })).toHaveAttribute("aria-expanded", "true");
  });
});

describe("Toolbar", () => {
  it("is a single tab stop with arrow-key movement inside", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Toolbar aria-label="Format">
          <ToolbarButton>Bold</ToolbarButton>
          <ToolbarButton>Italic</ToolbarButton>
        </Toolbar>
        <button type="button">After</button>
      </>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Bold" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: "Italic" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });
});

describe("Sidebar", () => {
  it("renders items as given elements and labels icon-only items when collapsed", async () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Sidebar>
        <SidebarContent>
          <SidebarGroup label="Main">
            <SidebarItem icon={<svg />} label="Inbox" badge={3} onClick={onClick} />
            <SidebarItem render={<a href="#sent" aria-current="page" />} icon={<svg />} label="Sent" />
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>,
    );
    expect(screen.getByText("Main")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Inbox/ })).toHaveTextContent("3");
    expect(screen.getByRole("link", { name: "Sent" })).toHaveAttribute("href", "#sent");
    await userEvent.setup().click(screen.getByRole("button", { name: /Inbox/ }));
    expect(onClick).toHaveBeenCalledOnce();

    rerender(
      <Sidebar collapsed>
        <SidebarContent>
          <SidebarGroup label="Main">
            <SidebarItem icon={<svg />} label="Inbox" badge={3} />
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>,
    );
    // Labels stay in the layout so they can fade, but are hidden from assistive tech.
    expect(screen.getByText("Main")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("3")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Inbox" })).toBeInTheDocument();
  });
});

describe("Resizable", () => {
  it("exposes keyboard-resizable separators", () => {
    render(
      <div style={{ width: 600, height: 200 }}>
        <ResizableGroup>
          <ResizablePanel defaultSize="30%">Left</ResizablePanel>
          <ResizableHandle grip />
          <ResizablePanel>Right</ResizablePanel>
        </ResizableGroup>
      </div>,
    );
    const handle = screen.getByRole("separator");
    expect(handle).toHaveAttribute("tabindex", "0");
    expect(handle).toHaveAttribute("aria-orientation");
    expect(screen.getByText("Left")).toBeInTheDocument();
  });
});

describe("PageHeader and EmptyState", () => {
  it("render their slots", () => {
    render(
      <>
        <PageHeader title="Projects" description="All of them" actions={<button type="button">New</button>} />
        <EmptyState title="Nothing here" description="Add one" action={<button type="button">Add</button>} />
      </>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Nothing here" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });
});
