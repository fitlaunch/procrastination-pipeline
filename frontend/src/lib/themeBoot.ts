// Shared with the server-rendered layout, so this file must not import React hooks.
export const THEME_STORAGE_KEY = "pm-theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

// Runs before first paint (inlined in layout.tsx) so a dark theme does not flash light.
export const themeBootScript = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia("${DARK_QUERY}").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}})();`;
