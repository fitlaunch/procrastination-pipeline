import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStoredTheme, resolveTheme, setTheme, useTheme } from "@/lib/theme";
import { themeBootScript } from "@/lib/themeBoot";

const mockSystemDark = (dark: boolean) =>
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({
        matches: dark,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList
  );

beforeEach(() => {
  localStorage.clear();
  mockSystemDark(false);
});

describe("theme", () => {
  it("defaults to the system theme", () => {
    expect(getStoredTheme()).toBe("system");
    localStorage.setItem("pm-theme", "bogus");
    expect(getStoredTheme()).toBe("system");
  });

  it("resolves the system theme from the device preference", () => {
    expect(resolveTheme("system")).toBe("light");
    mockSystemDark(true);
    expect(resolveTheme("system")).toBe("dark");
    expect(resolveTheme("light")).toBe("light");
  });

  it("stores, applies, and broadcasts a chosen theme", () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current).toEqual({ theme: "system", resolved: "light" });

    act(() => setTheme("dark"));

    expect(localStorage.getItem("pm-theme")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(result.current).toEqual({ theme: "dark", resolved: "dark" });
  });

  it("boot script applies the stored theme before React loads", () => {
    localStorage.setItem("pm-theme", "dark");
    document.documentElement.dataset.theme = "light";
    new Function(themeBootScript)();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
