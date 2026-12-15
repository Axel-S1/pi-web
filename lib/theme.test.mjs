import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { DARK_THEMES, LIGHT_THEMES, THEME_INIT_SCRIPT, THEME_OPTIONS, isDarkTheme, isThemePreference } from "./theme.ts";

test("first paint always applies the single dark theme, whatever was stored", () => {
  for (const stored of ["light", "ember", "auto", null, "", "unknown", new Error("Blocked")]) {
    const root = { dataset: {}, classList: { add: (name) => { root[name] = true; } } };
    runInNewContext(THEME_INIT_SCRIPT, {
      localStorage: {
        getItem: () => { if (stored instanceof Error) throw stored; return stored; },
        removeItem: () => {},
      },
      document: { documentElement: root },
    });
    assert.equal(root.dataset.theme, "dark");
    assert.equal(root.dark, true);
  }
});

test("there is exactly one theme and it is dark", () => {
  assert.deepEqual(THEME_OPTIONS.map(({ id }) => id), ["dark"]);
  assert.deepEqual([...LIGHT_THEMES], []);
  assert.deepEqual([...DARK_THEMES], ["dark"]);
  assert.equal(isDarkTheme("dark"), true);
  assert.equal(isThemePreference("dark"), true);
  assert.equal(isThemePreference("light"), false);
});
