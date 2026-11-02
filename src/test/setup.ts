import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Testing Library only auto-cleans when vitest globals are on; they aren't here.
afterEach(cleanup);

// jsdom has no ResizeObserver; react-resizable-panels and Base UI's ScrollArea need one to mount.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Nor Element.getAnimations, which Base UI calls before unmounting animated panels.
Element.prototype.getAnimations ??= () => [];
