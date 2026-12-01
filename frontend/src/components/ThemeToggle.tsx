"use client";

import { Moon, Sun } from "lucide-react";
import { setTheme, useTheme, type Theme } from "@/lib/theme";

type ThemeToggleProps = {
  onChange?: (theme: Theme) => void;
};

export const ThemeToggle = ({ onChange }: ThemeToggleProps) => {
  const { resolved } = useTheme();
  const next = resolved === "dark" ? "light" : "dark";
  const Icon = resolved === "dark" ? Sun : Moon;

  return (
    <button
      aria-label={next === "dark" ? "Switch to night mode" : "Switch to day mode"}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--stroke)] text-[var(--text-secondary)] transition hover:border-[var(--accent-yellow)] hover:text-[var(--text-primary)]"
      onClick={() => {
        setTheme(next);
        onChange?.(next);
      }}
      title={next === "dark" ? "Night mode" : "Day mode"}
      type="button"
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
    </button>
  );
};
