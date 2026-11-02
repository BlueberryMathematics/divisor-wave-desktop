import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import { Button } from "./button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "./context-menu";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, MenuItem } from "./dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Toaster, toast } from "./toast";

describe("Dialog", () => {
  it("traps focus while open, closes on Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger render={<Button />}>Open</DialogTrigger>
        <DialogContent>
          <DialogTitle>Rename</DialogTitle>
          <input aria-label="Name" />
        </DialogContent>
      </Dialog>,
    );
    const trigger = screen.getByRole("button", { name: "Open" });
    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Rename" });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("has a close button", async () => {
    const user = userEvent.setup();
    render(
      <Dialog defaultOpen>
        <DialogContent>
          <DialogTitle>Info</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    await user.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("AlertDialog", () => {
  it("ignores outside clicks and closes through its buttons", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(
      <AlertDialog>
        <AlertDialogTrigger render={<Button />}>Delete</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Delete it?</AlertDialogTitle>
          <AlertDialogClose render={<Button />} onClick={onDelete}>
            Confirm
          </AlertDialogClose>
        </AlertDialogContent>
      </AlertDialog>,
    );
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete it?" });
    await user.click(document.body);
    expect(dialog).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onDelete).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});

describe("Popover", () => {
  it("opens from its trigger and closes on Escape", async () => {
    const user = userEvent.setup();
    render(
      <Popover>
        <PopoverTrigger render={<Button />}>Options</PopoverTrigger>
        <PopoverContent>Panel body</PopoverContent>
      </Popover>,
    );
    await user.click(screen.getByRole("button", { name: "Options" }));
    expect(await screen.findByText("Panel body")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Panel body")).not.toBeInTheDocument());
  });
});

describe("DropdownMenu", () => {
  it("is keyboard driven: arrows move, Enter activates and closes", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    const onDelete = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <MenuItem onClick={onRename}>Rename</MenuItem>
          <MenuItem onClick={onDelete} tone="danger">
            Delete
          </MenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole("button", { name: "Actions" }));
    await screen.findByRole("menu");
    await user.keyboard("{ArrowDown}");
    await user.keyboard("{ArrowDown}");
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveAttribute("data-highlighted"),
    );
    await user.keyboard("{Enter}");
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onRename).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });
});

describe("ContextMenu", () => {
  it("opens on right-click", async () => {
    const onOpen = vi.fn();
    render(
      <ContextMenu>
        <ContextMenuTrigger>notes.md</ContextMenuTrigger>
        <ContextMenuContent>
          <MenuItem onClick={onOpen}>Open</MenuItem>
        </ContextMenuContent>
      </ContextMenu>,
    );
    fireEvent.contextMenu(screen.getByText("notes.md"), { clientX: 20, clientY: 20 });
    const item = await screen.findByRole("menuitem", { name: "Open" });
    await userEvent.setup().click(item);
    expect(onOpen).toHaveBeenCalledOnce();
  });
});

describe("toast", () => {
  it("shows title, description and an action, then dismisses", async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    render(<Toaster />);
    act(() => {
      toast.success("Exported", { description: "3 files", action: { label: "Undo", onClick: onUndo } });
    });
    expect(await screen.findByText("Exported")).toBeInTheDocument();
    expect(screen.getByText("3 files")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledOnce();
    act(() => toast.dismiss());
    await waitFor(() => expect(screen.queryByText("Exported")).not.toBeInTheDocument());
  });

  it("follows a promise from loading to success", async () => {
    render(<Toaster />);
    let resolve!: (n: number) => void;
    act(() => {
      void toast.promise(new Promise<number>((r) => (resolve = r)), {
        loading: "Saving…",
        success: (n) => `Saved ${n} items`,
        error: "Failed",
      });
    });
    expect(await screen.findByText("Saving…")).toBeInTheDocument();
    await act(async () => resolve(2));
    expect(await screen.findByText("Saved 2 items")).toBeInTheDocument();
    act(() => toast.dismiss());
  });
});
