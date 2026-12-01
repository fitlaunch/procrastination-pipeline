import "@testing-library/jest-dom";
import { vi } from "vitest";

// jsdom has no matchMedia; report a light system preference by default.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
});
