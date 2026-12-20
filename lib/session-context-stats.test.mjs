import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { computeContextStats, currentSystemMessage, sliceBranch, CONTEXT_COMPOSITION_KEYS } =
  await jiti.import("./session-context-stats.ts");

// Entries are the file's lines: `{type, id, parentId, timestamp, ...}`. These
// build the shapes pi writes, so the assertions describe real sessions.

function systemEntry(id, { content = "", sections = {}, toolsAdded } = {}, parentId = null) {
  return {
    type: "message",
    id,
    parentId,
    timestamp: "2026-01-01T00:00:00.000Z",
    message: { role: "system", content, sections, toolsAdded, timestamp: 0 },
  };
}

function userEntry(id, parentId, content = "hello") {
  return { type: "message", id, parentId, timestamp: "2026-01-01T00:00:01.000Z", message: { role: "user", content, timestamp: 0 } };
}

function assistantEntry(id, parentId, { blocks = [{ type: "text", text: "ok" }], usage, durationMs } = {}) {
  return {
    type: "message",
    id,
    parentId,
    timestamp: "2026-01-01T00:00:02.000Z",
    message: {
      role: "assistant",
      content: blocks,
      model: "test-model",
      provider: "test-provider",
      usage,
      durationMs,
      timestamp: 0,
    },
  };
}

function toolResultEntry(id, parentId, content = "result", { usage, durationMs } = {}) {
  return {
    type: "message",
    id,
    parentId,
    timestamp: "2026-01-01T00:00:03.000Z",
    message: { role: "toolResult", toolCallId: "call-1", toolName: "read", content, isError: false, usage, durationMs, timestamp: 0 },
  };
}

function usage({ input = 100, output = 10, cacheRead = 0, cacheWrite = 0, total } = {}) {
  return {
    input,
    output,
    cacheRead,
    cacheWrite,
    totalTokens: total ?? input + output + cacheRead + cacheWrite,
    cost: { input: 0.001, output: 0.002, cacheRead: 0, cacheWrite: 0, total: 0.003 },
  };
}

/** The leaf of a linear chain of entries, which is what `getLeafId()` returns. */
const leafOf = (entries) => entries[entries.length - 1].id;

test("an empty session reports zeros, not nulls, for what it counted", () => {
  const stats = computeContextStats([], null);
  assert.equal(stats.counts.turns, 0);
  assert.equal(stats.counts.steps, 0);
  assert.equal(stats.counts.modelReplies, 0);
  assert.equal(stats.billed.total, 0);
  assert.equal(stats.billed.cacheHitRate, null);
  assert.equal(stats.current.tokens, null);
  assert.equal(stats.current.percent, null);
  assert.deepEqual(stats.timeline, []);
  assert.deepEqual(stats.current.composition, []);
  assert.equal(stats.skillLoads, null);
});

test("counts turns, responses, tool calls and the tool mix over the active branch", () => {
  const entries = [
    systemEntry("s", { content: "base" }),
    userEntry("u1", "s"),
    assistantEntry("a1", "u1", {
      blocks: [
        { type: "toolCall", toolCallId: "c1", name: "read", arguments: { path: "/a" } },
        { type: "toolCall", toolCallId: "c2", name: "read", arguments: { path: "/b" } },
        { type: "toolCall", toolCallId: "c3", name: "bash", arguments: { command: "ls" } },
      ],
      usage: usage(),
    }),
    toolResultEntry("t1", "a1"),
    userEntry("u2", "t1"),
    assistantEntry("a2", "u2", { usage: usage() }),
  ];
  const stats = computeContextStats(entries, leafOf(entries));
  assert.equal(stats.counts.turns, 2);
  assert.equal(stats.counts.modelReplies, 2);
  assert.equal(stats.counts.steps, 3);
  assert.deepEqual(stats.toolMix, [
    { name: "read", count: 2 },
    { name: "bash", count: 1 },
  ]);
  assert.equal(stats.io.reads, 2);
  assert.equal(stats.io.commands, 1);
  assert.equal(stats.io.writes, 0);
});

test("billed totals sum usage over the whole file, including compaction and usage entries", () => {
  const entries = [
    systemEntry("s", { content: "base" }),
    userEntry("u1", "s"),
    assistantEntry("a1", "u1", { usage: usage({ input: 100, output: 10, cacheRead: 40 }) }),
    { type: "compaction", id: "c1", parentId: "a1", timestamp: "2026-01-01T00:00:04.000Z", summary: "s", usage: usage({ input: 7, output: 3 }) },
    { type: "usage", id: "x1", parentId: "c1", timestamp: "2026-01-01T00:00:05.000Z", usage: usage({ input: 5, output: 2 }) },
  ];
  const stats = computeContextStats(entries, "x1");
  assert.equal(stats.billed.input, 112);
  assert.equal(stats.billed.output, 15);
  assert.equal(stats.billed.cacheRead, 40);
  assert.equal(stats.billed.total, 112 + 15 + 40 + 0);
  assert.ok(stats.billed.cacheHitRate > 0.2 && stats.billed.cacheHitRate < 0.3);
});

test("the composition splits the system prompt by named section", () => {
  const entries = [
    systemEntry("s", {
      content: "base prompt " .repeat(10),
      sections: { tools: "t".repeat(400), skills: "k".repeat(40), project_context: "p".repeat(80), rules: "r".repeat(200) },
    }),
    userEntry("u1", "s"),
  ];
  const stats = computeContextStats(entries, leafOf(entries));
  const byKey = Object.fromEntries(stats.current.composition.map((part) => [part.key, part.tokens]));
  assert.ok(byKey.toolDefinitions > 0);
  assert.ok(byKey.skillInjection > 0);
  assert.ok(byKey.injectedContext > 0);
  assert.ok(byKey.systemPrompt > 0);
  // The parts are scaled onto the estimate, so they sum to it.
  const sum = stats.current.composition.reduce((total, part) => total + part.tokens, 0);
  assert.equal(sum, stats.current.tokens);
  // Only categories that hold something are present: the four sections mapped
  // above plus the user message the fixture also carries.
  assert.deepEqual(stats.current.composition.map((part) => part.key).sort(), [
    "injectedContext", "skillInjection", "systemPrompt", "toolDefinitions", "userMessages",
  ]);
  for (const key of Object.keys(byKey)) assert.ok(CONTEXT_COMPOSITION_KEYS.includes(key));
});

test("a later system message replaces the sections it names and null removes one", () => {
  const first = systemEntry("s1", { content: "base", sections: { rules: "old", docs: "keep" } });
  const second = systemEntry("s2", { content: "", sections: { rules: "new", docs: null } }, "s1");
  const current = currentSystemMessage([first.message, second.message]);
  assert.equal(current.content, "base");
  assert.deepEqual(current.sections, { rules: "new" });
});

test("current.tokens matches pi's usage-plus-trailing estimate", async () => {
  const { buildSessionProjection, calculateContextTokens, estimateTokens } = await jiti.import("@earendil-works/pi-coding-agent");
  const entries = [
    systemEntry("s", { content: "system prompt text" }),
    userEntry("u1", "s", "a".repeat(400)),
    assistantEntry("a1", "u1", { usage: usage({ input: 200, output: 20 }) }),
    userEntry("u2", "a1", "b".repeat(800)),
  ];
  const leaf = leafOf(entries);
  const projection = buildSessionProjection(entries, leaf);
  let lastUsageIndex = null;
  let usageTokens = 0;
  for (let index = projection.messages.length - 1; index >= 0; index -= 1) {
    const message = projection.messages[index];
    if (message.role !== "assistant" || !message.usage) continue;
    usageTokens = calculateContextTokens(message.usage);
    if (usageTokens > 0) { lastUsageIndex = index; break; }
  }
  let trailing = 0;
  for (let index = lastUsageIndex + 1; index < projection.messages.length; index += 1) {
    trailing += estimateTokens(projection.messages[index]);
  }
  const stats = computeContextStats(entries, leaf);
  assert.equal(stats.current.tokens, usageTokens + trailing);
});

test("percent is null without a known window, and computed with one", () => {
  const entries = [systemEntry("s", { content: "x".repeat(400) }), userEntry("u1", "s")];
  const noWindow = computeContextStats(entries, leafOf(entries));
  assert.equal(noWindow.current.percent, null);
  assert.equal(noWindow.reserve.triggerTokens, null);

  const withWindow = computeContextStats(entries, leafOf(entries), {
    contextWindow: 200_000,
    compaction: { enabled: true, reserveTokens: 16_384, keepRecentTokens: 20_000 },
  });
  assert.equal(withWindow.current.contextWindow, 200_000);
  assert.ok(withWindow.current.percent > 0);
  assert.equal(withWindow.reserve.triggerTokens, 200_000 - 16_384);
});

test("timing sums response and tool durations and floors overhead at zero", () => {
  const entries = [
    systemEntry("s", { content: "base" }),
    userEntry("u1", "s"),
    assistantEntry("a1", "u1", { usage: usage(), durationMs: 1000 }),
    toolResultEntry("t1", "a1", "out", { usage: usage(), durationMs: 500 }),
  ];
  const stats = computeContextStats(entries, leafOf(entries), { activeMs: 1200 });
  assert.equal(stats.timing.modelMs, 1000);
  assert.equal(stats.timing.toolMs, 500);
  assert.equal(stats.timing.activeMs, 1200);
  // 1200 - 1000 - 500 is negative, so overhead reads 0 rather than a negative span.
  assert.equal(stats.timing.overheadMs, 0);
});

test("the timeline is one point per response with prompt tokens and deltas", () => {
  const entries = [
    systemEntry("s", { content: "base" }),
    userEntry("u1", "s"),
    assistantEntry("a1", "u1", { usage: usage({ input: 100, output: 5, cacheRead: 50 }) }),
    assistantEntry("a2", "a1", { usage: usage({ input: 120, output: 6, cacheRead: 60 }) }),
  ];
  const stats = computeContextStats(entries, leafOf(entries));
  assert.equal(stats.timeline.length, 2);
  assert.equal(stats.timeline[0].index, 1);
  assert.equal(stats.timeline[0].promptTokens, 150);
  assert.equal(stats.timeline[0].deltaTokens, 150);
  assert.equal(stats.timeline[1].promptTokens, 180);
  assert.equal(stats.timeline[1].deltaTokens, 30);
});

test("the branch follows parent links, so a sibling branch is not counted", () => {
  const entries = [
    systemEntry("s", { content: "base" }),
    userEntry("u1", "s"),
    assistantEntry("a1", "u1", { usage: usage() }),
    userEntry("u2", "a1"),
    assistantEntry("a2", "u2", { usage: usage() }),
    // An abandoned sibling growing from u1.
    userEntry("u3", "a1"),
    assistantEntry("a3", "u3", { usage: usage() }),
  ];
  const branch = sliceBranch(entries, "a2");
  assert.deepEqual(branch.map((entry) => entry.id), ["s", "u1", "a1", "u2", "a2"]);
  const stats = computeContextStats(entries, "a2");
  assert.equal(stats.counts.turns, 2);
  assert.equal(stats.counts.modelReplies, 2);
});

test("events count compaction, injected messages and context edits on the branch", () => {
  const entries = [
    systemEntry("s", { content: "base" }),
    userEntry("u1", "s"),
    { type: "custom_message", id: "cm", parentId: "u1", timestamp: "2026-01-01T00:00:03.000Z", customType: "x", content: "injected", display: true },
    { type: "context_edit", id: "ce", parentId: "cm", timestamp: "2026-01-01T00:00:04.000Z", edit: { type: "prune" } },
    { type: "compaction", id: "cp", parentId: "ce", timestamp: "2026-01-01T00:00:05.000Z", summary: "s" },
  ];
  const stats = computeContextStats(entries, "cp");
  assert.equal(stats.events.injected, 1);
  assert.equal(stats.events.pruned, 1);
  assert.equal(stats.events.compacted, 1);
});

test("skill loads stay null: pi records the section, not a load event", () => {
  const entries = [systemEntry("s", { content: "base", sections: { skills: "a skill" } }), userEntry("u1", "s")];
  assert.equal(computeContextStats(entries, leafOf(entries)).skillLoads, null);
});

test("a trimmed window still charges the whole system prompt and fills the rest from the newest messages", () => {
  const entries = [
    systemEntry("s", { content: "s".repeat(400), sections: { tools: "t".repeat(400) } }),
    userEntry("u1", "s", "old message " .repeat(50)),
    assistantEntry("a1", "u1", { blocks: [{ type: "text", text: "old reply " .repeat(50) }], usage: usage({ input: 500 }) }),
    userEntry("u2", "a1", "new message " .repeat(50)),
    assistantEntry("a2", "u2", { blocks: [{ type: "text", text: "new reply " .repeat(50) }], usage: usage({ input: 200, cacheRead: 0 }) }),
  ];
  const leaf = leafOf(entries);
  const full = computeContextStats(entries, leaf);
  // The system prompt is in every request, whatever else got dropped.
  const trimmed = computeContextStats(entries, leaf, { contextWindow: 200_000 });
  const systemFull = full.current.composition.find((part) => part.key === "systemPrompt").tokens;
  const systemTrimmed = trimmed.current.composition.find((part) => part.key === "systemPrompt").tokens;
  assert.equal(systemTrimmed, systemFull);
  // The ring still adds up to the reported total.
  assert.equal(
    trimmed.current.composition.reduce((sum, part) => sum + part.tokens, 0),
    trimmed.current.tokens,
  );
  // The newest reply is charged in full; the oldest history is what a trim drops.
  assert.ok(trimmed.current.composition.some((part) => part.key === "assistantMessages"));
});

test("billed composition is the lifetime split and always sums to the bill", () => {
  const entries = [
    systemEntry("s", { content: "s".repeat(40) }),
    userEntry("u1", "s", "hi"),
    assistantEntry("a1", "u1", { blocks: [{ type: "text", text: "x".repeat(4000) }], usage: usage({ input: 2000, output: 10 }) }),
  ];
  const stats = computeContextStats(entries, leafOf(entries));
  assert.equal(
    stats.billedComposition.reduce((sum, part) => sum + part.tokens, 0),
    stats.billed.total,
  );
  // The projection fits inside the billed prompt, so the window split has the
  // same proportions as the lifetime one.
  const windowAssistant = stats.current.composition.find((part) => part.key === "assistantMessages")?.ratio ?? 0;
  const billedAssistant = stats.billedComposition.find((part) => part.key === "assistantMessages")?.ratio ?? 0;
  assert.ok(Math.abs(windowAssistant - billedAssistant) < 0.02);
});
