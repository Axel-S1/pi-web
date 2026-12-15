import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { OAUTH_LOGIN_TEXT, localizeOAuthText } = await jiti.import("./oauth-login-text.ts");
const { interpolateMessage } = await jiti.import("./i18n/format.ts");
const { enLocale } = await jiti.import("./i18n/messages/en.ts");

const translator = (_locale) => (key, params) => interpolateMessage(enLocale.messages[key], params);
const en = translator("en");

/** The source of pi's built-in sign-ins, and of the SDK's adapter for extension providers' old callbacks. */
async function piLoginSource() {
  const oauthDir = new URL("../node_modules/@earendil-works/pi-ai/dist/auth/oauth/", import.meta.url);
  const files = (await readdir(oauthDir)).filter((name) => name.endsWith(".js")).map((name) => new URL(name, oauthDir));
  files.push(new URL("../node_modules/@earendil-works/pi-coding-agent/dist/core/provider-composer.js", import.meta.url));
  return (await Promise.all(files.map((file) => readFile(file, "utf8")))).join("\n");
}

test("every line Pi Web translates is still one pi's sign-ins send", async () => {
  const source = await piLoginSource();
  for (const { pi } of OAUTH_LOGIN_TEXT) {
    // A `{name}` part is a template expression in pi's source, or a name written
    // out in each provider's own line ("Select Anthropic login method:").
    const pattern = pi
      .split(/\{\w+\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("(?:\\$\\{[^}]+\\}|[A-Z][\\w ]*?)");
    assert.match(source, new RegExp(pattern), `pi no longer sends: ${pi}`);
  }
});

test("a known line reads in English, with the parts pi filled in", () => {
  assert.equal(localizeOAuthText("Finishing sign-in...", en), "Finishing sign-in…");
  assert.equal(localizeOAuthText("Unpaid Services terms", en), "Unpaid Services terms");
  assert.equal(localizeOAuthText("Select OpenAI Codex login method:", en), "Select OpenAI Codex login method:");
  assert.equal(
    localizeOAuthText("Listening for OpenRouter OAuth callback on http://localhost:3000/callback", en),
    "Waiting for the OAuth callback on http://localhost:3000/callback",
  );
  assert.equal(localizeOAuthText("Listening for OAuth callback on http://127.0.0.1:1455/cb", en), "Waiting for the OAuth callback on http://127.0.0.1:1455/cb");
});

test("text Pi Web does not know is shown as pi sent it", () => {
  for (const text of ["Log in to Acme with your badge", "Finishing sign-in", "Finishing sign-in... now", ""]) {
    assert.equal(localizeOAuthText(text, en), text);
  }
});

test("English translates every line, keeping its parts", () => {
  const { messages } = enLocale;
  for (const { pi, key } of OAUTH_LOGIN_TEXT) {
    assert.ok(messages[key], `en: ${key}`);
    for (const [, name] of messages[key].matchAll(/\{(\w+)\}/g)) {
      assert.ok(pi.includes(`{${name}}`), `en: ${key} uses {${name}}, which "${pi}" does not fill`);
    }
  }
});
