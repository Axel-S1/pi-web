"use client";

import { isDarkTheme, type ResolvedTheme, type ThemePreference } from "@/lib/theme";

export type { ThemePreference, ResolvedTheme } from "@/lib/theme";

// Single fixed dark theme — nothing to switch, store or listen to.
const NOOP = (_preference: ThemePreference, _origin?: { x: number; y: number }) => {};

export function useTheme() {
  return {
    theme: "dark" as ResolvedTheme,
    preference: "dark" as ThemePreference,
    setThemePreference: NOOP,
    isDark: isDarkTheme("dark"),
  };
}
