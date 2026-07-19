// Light / Dark / System theme, persisted. "system" removes the data-theme
// attribute so CSS falls back to prefers-color-scheme; "light"/"dark" force it.

export type Theme = "system" | "light" | "dark";

const KEY = "devspace.theme";

export function loadTheme(): Theme {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" ? v : "system";
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }
  localStorage.setItem(KEY, theme);
}
