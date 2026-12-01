import { useSyncExternalStore } from "react";
import { DARK_QUERY, THEME_STORAGE_KEY } from "@/lib/themeBoot";

export type Theme = "light" | "dark" | "system";

const themeChangeEvent = "pm-theme-changed";

export const getStoredTheme = (): Theme => {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
};

export const resolveTheme = (theme: Theme): "light" | "dark" =>
  theme === "system" ? (window.matchMedia(DARK_QUERY).matches ? "dark" : "light") : theme;

export const applyTheme = (theme: Theme) => {
  document.documentElement.dataset.theme = resolveTheme(theme);
};

export const setTheme = (theme: Theme) => {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  applyTheme(theme);
  window.dispatchEvent(new Event(themeChangeEvent));
};

const subscribe = (callback: () => void) => {
  const media = window.matchMedia(DARK_QUERY);
  const onSystemChange = () => {
    applyTheme(getStoredTheme());
    callback();
  };
  window.addEventListener(themeChangeEvent, callback);
  media.addEventListener("change", onSystemChange);
  return () => {
    window.removeEventListener(themeChangeEvent, callback);
    media.removeEventListener("change", onSystemChange);
  };
};

// Snapshot is "theme:resolved" so the hook re-renders when either changes.
const getSnapshot = () => {
  const theme = getStoredTheme();
  return `${theme}:${resolveTheme(theme)}`;
};

export const useTheme = () => {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => "system:light");
  const [theme, resolved] = snapshot.split(":") as [Theme, "light" | "dark"];
  return { theme, resolved };
};
