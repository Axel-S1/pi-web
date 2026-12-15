// One fixed dark theme. There is no theme picker and no stored preference:
// the palette lives on :root in app/globals.css (class "dark" on <html>).
export type ThemePreference = "dark";
export type ResolvedTheme = "dark";

export const THEME_OPTIONS = [{ id: "dark", label: "settings.themeDark", scheme: "dark" }] as const;
export const LIGHT_THEMES: readonly ResolvedTheme[] = [];
export const DARK_THEMES: readonly ResolvedTheme[] = ["dark"];

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "dark";
}

export function isDarkTheme(_theme: ResolvedTheme): boolean {
  return true;
}

// Applied before first paint by app/layout.tsx: force the single dark theme,
// ignoring any theme a previous build stored in localStorage.
export const THEME_INIT_SCRIPT = `(function(){var r=document.documentElement;r.dataset.theme="dark";r.classList.add("dark");try{localStorage.removeItem("pi-theme")}catch(e){}})();`;
