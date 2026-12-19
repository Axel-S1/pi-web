import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { createJiti } from "jiti";

// The page is a CSS module consumer; the test only needs the markup.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(".module.css")) {
      return {
        url: "data:text/javascript,export default new Proxy({}, { get: (_, key) => String(key) })",
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@/hooks/useI18n");
const { StartPanel } = await jiti.import("./StartPanel.tsx");

const noop = () => {};
const render = (props) => renderToStaticMarkup(
  React.createElement(I18nProvider, null, React.createElement(StartPanel, {
    onOpenFiles: noop,
    onOpenChanges: noop,
    onNewTerminal: noop,
    onNewSideChat: noop,
    ...props,
  })),
);

test("the page is its four cards and nothing else", () => {
  const html = render({ cwd: "/tmp/project", changesCount: 3, canStartSideChat: true });
  for (const key of ["files", "changes", "terminal", "sideChat"]) {
    assert.ok(html.includes(`data-start-card="${key}"`), `missing the ${key} card`);
  }
  // Settings and More are not the panel's job: settings is the sidebar's footer.
  assert.ok(!html.includes('data-start-card="more"'));
  assert.ok(!html.includes('data-start-card="settings"'));
  assert.ok(html.includes("3 changed files"));
});

test("a card says what is missing instead of doing nothing", () => {
  const html = render({ cwd: null, changesCount: 0, canStartSideChat: false });
  assert.ok(html.includes("No changes"));
  assert.ok(html.includes("Send a message first"));
  assert.ok(html.includes("disabled"));
});

test("the error a refused card answers is shown", () => {
  const html = render({ cwd: "/tmp/project", changesCount: 0, canStartSideChat: true, error: "Nothing to fork" });
  assert.ok(html.includes('role="alert"'));
  assert.ok(html.includes("Nothing to fork"));
});
