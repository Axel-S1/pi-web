import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { interopDefault: true, moduleCache: false });
const { runEndedWithMarkupToolCall, resolveAutoContinueMarkup, MARKUP_CONTINUATION_MESSAGE } =
  await jiti.import("./agent-session-wrapper.ts");

// Built by concatenation so this file never contains the literal markup.
const ATEM_CLOSE = "</atem:function_calls>";
const ANTML_CLOSE = "</antml:invoke>";

test("detects a run that ended with tool-call markup as plain text", () => {
  assert.equal(runEndedWithMarkupToolCall({ content: [{ type: "text", text: "<atem:function_calls><atem:invoke name=\"bash\">" + ATEM_CLOSE }] }), true);
  assert.equal(runEndedWithMarkupToolCall({ content: [{ type: "text", text: '<antml:invoke name="bash"/>' }] }), true);
  assert.equal(runEndedWithMarkupToolCall({ content: [{ type: "text", text: '<antml:invoke name="bash">' + ANTML_CLOSE }] }), true);
});

test("does not flag prose, real tool calls, or non-array content", () => {
  assert.equal(runEndedWithMarkupToolCall({ content: [{ type: "text", text: "done " + ATEM_CLOSE + " trailing prose" }] }), false);
  assert.equal(runEndedWithMarkupToolCall({ content: [{ type: "text", text: "Done. All tests pass." }] }), false);
  assert.equal(runEndedWithMarkupToolCall({ content: [{ type: "toolCall", name: "bash" }, { type: "text", text: "x" + ATEM_CLOSE }] }), false);
  assert.equal(runEndedWithMarkupToolCall({ content: "Done." }), false);
  assert.equal(runEndedWithMarkupToolCall(undefined), false);
});

test("auto-continue knob defaults on and honours 0/false", () => {
  assert.equal(resolveAutoContinueMarkup(undefined), true);
  assert.equal(resolveAutoContinueMarkup(""), true);
  assert.equal(resolveAutoContinueMarkup("0"), false);
  assert.equal(resolveAutoContinueMarkup("false"), false);
  assert.equal(resolveAutoContinueMarkup("1"), true);
  assert.equal(resolveAutoContinueMarkup("true"), true);
  assert.match(MARKUP_CONTINUATION_MESSAGE, /structured tool calls/);
});
