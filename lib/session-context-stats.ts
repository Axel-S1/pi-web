import {
  DEFAULT_COMPACTION_SETTINGS,
  buildSessionProjection,
  calculateContextTokens,
  estimateTokens,
  type SessionEntry,
  type SessionMessageEntry,
} from "@earendil-works/pi-coding-agent";
import { CONTEXT_COMPOSITION_KEYS, type ContextCompositionKey } from "./context-composition-keys";

/**
 * pi's compaction settings, resolved: `SettingsManager.getCompactionSettings()`
 * answers exactly these three numbers (the package root also exports a
 * settings-*schema* `CompactionSettings` whose fields are all optional, which
 * is why this names the resolved shape instead).
 */
export interface ResolvedCompactionSettings {
  enabled: boolean;
  reserveTokens: number;
  keepRecentTokens: number;
}

/**
 * The numbers behind the right panel's context tab: what dsh-context shows,
 * answered from the session itself.
 *
 * Two kinds of number live here, and the panel keeps them apart:
 *
 * - **Billed** totals come from the `usage` pi records on every response and on
 *   the entries that carry usage without entering context (`usage`, compaction,
 *   branch summaries). They are what was paid for, summed over the whole file,
 *   exactly as `computeSessionStats()` sums them.
 * - **Context** figures are pi's own chars/4 estimate over the active branch.
 *   The total is the same estimate `getContextUsage()` reports; only the *split*
 *   into categories is this module's own reasoning, which is why it is scaled
 *   onto that total rather than summed independently.
 *
 * Pure: entries in, payload out. A route, a test and the live wrapper therefore
 * all agree.
 */

type SessionMessage = SessionMessageEntry["message"];
type SystemMessage = Extract<SessionMessage, { role: "system" }>;
type AssistantMessage = Extract<SessionMessage, { role: "assistant" }>;

export { CONTEXT_COMPOSITION_KEYS };
export type { ContextCompositionKey };

export interface ContextCompositionPart {
  key: ContextCompositionKey;
  tokens: number;
  /** Part of the total, 0..1. */
  ratio: number;
}

export interface ContextTimelinePoint {
  /** 1-based request index, so the chart's x axis reads as requests. */
  index: number;
  timestamp: string;
  /** Prompt tokens the request carried: input + cache read + cache write. */
  promptTokens: number;
  outputTokens: number;
  /** Change against the previous request's prompt, for the delta bars. */
  deltaTokens: number;
  /**
   * That request's prompt, split by category, scaled onto `promptTokens`. The
   * ribbon stacks these, so each band is what that category contributed to the
   * request — the same split the composition ring shows, taken at this moment.
   */
  parts: Record<ContextCompositionKey, number>;
}

/** One phase of a response, as dsh's Timing card lists them. */
export interface ContextTimingPhase {
  /** Wall time the phase took; null when pi records nothing to derive it from. */
  ms: number | null;
  /** How many of them there were: calls, blocks or runs. */
  units: number;
  /**
   * True when the figure is apportioned rather than measured. pi stores one
   * duration per response, not per phase, so the model's phases are split by
   * their share of the response's output tokens.
   */
  estimated: boolean;
}

export interface ContextTiming {
  /** Model wall time: every response's own `durationMs`. */
  modelMs: number;
  /** Tool execution: every tool result's `durationMs`. */
  toolMs: number;
  /** Active session time neither covers: `activeMs - modelMs - toolMs`, floored at 0. */
  overheadMs: number;
  activeMs: number;
  /** Output tokens per second of model time, or null before the model has replied. */
  outputSpeed: number | null;

  /**
   * The response's own phases, in dsh's order.
   *
   * `ttft` is always null: pi records when a response finished, never when its
   * first token arrived, so time-to-first-token is not recoverable from the
   * session file. The three middle phases share `modelMs` by output-token
   * weight. `tools` is measured: each tool result's own `durationMs`.
   */
  phases: {
    ttft: ContextTimingPhase;
    reasoning: ContextTimingPhase;
    text: ContextTimingPhase;
    toolArg: ContextTimingPhase;
    tools: ContextTimingPhase;
  };
}

/** The phase a band of active time belongs to; dsh's own five, minus TTFT. */
export type ContextTimingSpanKind = "reasoning" | "text" | "toolArg" | "tools" | "other";

/**
 * One stretch of active time, as the Timing card's strip draws it.
 *
 * The bands tile the active clock in order, so they sum exactly to
 * `timing.activeMs`, which is the strip's axis. A band that ends at a tool
 * result is `tools`. A band that ends at a response is that response's own
 * generation time, split between reasoning, answer and tool arguments by what
 * it produced. TTFT has no band: pi records when a response finished, never
 * when its first token arrived, so that stretch cannot be separated here and
 * stays inside the response's generation band.
 */
export interface ContextTimingSpan {
  kind: ContextTimingSpanKind;
  /** Milliseconds since the session's first timed entry. */
  start: number;
  end: number;
}

export interface ContextStats {
  model: { provider: string; modelId: string } | null;
  contextWindow: number | null;

  counts: {
    /** User messages on the branch. */
    turns: number;
    /** Assistant responses on the branch. */
    modelReplies: number;
    /** Tool calls the model asked for. */
    steps: number;
  };
  /** pi records the skills *section* of the prompt, not a skill load event. */
  skillLoads: null;
  events: { injected: number; compacted: number; pruned: number };

  io: {
    userPrompts: number;
    reads: number;
    writes: number;
    images: number;
    commands: number;
  };
  /** Tool calls by name, most used first. */
  toolMix: { name: string; count: number }[];

  /** Billed across the whole file, like the stats popover. */
  billed: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    total: number;
    cost: number;
    /** cacheRead / (input + cacheRead + cacheWrite), or null before any prompt. */
    cacheHitRate: number | null;
  };
  /** The billed total split by the current context's ratios. Estimated, as dsh's is. */
  billedComposition: ContextCompositionPart[];

  timing: ContextTiming;

  current: {
    /** The same estimate `getContextUsage()` reports, or null when there is no context. */
    tokens: number | null;
    contextWindow: number | null;
    percent: number | null;
    composition: ContextCompositionPart[];
  };
  /** Where pi's auto-compaction fires: `reserveTokens` back from the window. */
  reserve: {
    enabled: boolean;
    reserveTokens: number;
    keepRecentTokens: number;
    /** The context token count at which auto-compaction triggers. */
    triggerTokens: number | null;
  };

  timeline: ContextTimelinePoint[];

  /**
   * Active time as the Timing card's strip draws it: one band per response and
   * per tool result, in order, on the same clock as `timing.activeMs`.
   */
  timingSpans: ContextTimingSpan[];
}

interface Usage {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  totalTokens?: number;
  /** Reasoning tokens, when the provider reports them; absent otherwise. */
  reasoning?: number;
  cost?: { total?: number };
}

/** Which ring slice a named system-prompt section belongs to. */
function sectionCategory(name: string): "systemPrompt" | "toolDefinitions" | "injectedContext" | "skillInjection" {
  if (name === "tools") return "toolDefinitions";
  if (name === "skills") return "skillInjection";
  if (name === "project_context") return "injectedContext";
  return "systemPrompt";
}

function emptyParts(): Record<ContextCompositionKey, number> {
  return {
    systemPrompt: 0,
    toolDefinitions: 0,
    userMessages: 0,
    injectedContext: 0,
    skillInjection: 0,
    toolCalls: 0,
    assistantMessages: 0,
    toolResults: 0,
  };
}

/**
 * The system prompt in force now: every system message replayed, later ones
 * replacing the sections they name and `null` removing one — pi's own replay
 * rule (`SystemMessage.sections`). `buildSessionProjection()` has already
 * applied compactions, so the leading message here is the current base.
 */
export function currentSystemMessage(messages: readonly SessionMessage[]): SystemMessage | null {
  let current: SystemMessage | null = null;
  for (const message of messages) {
    if (message.role !== "system") continue;
    if (!current) {
      current = { ...message, sections: message.sections ? { ...message.sections } : undefined };
      continue;
    }
    const sections: Record<string, string | null> = { ...(current.sections ?? {}) };
    for (const [name, value] of Object.entries(message.sections ?? {})) {
      if (value === null) delete sections[name];
      else sections[name] = value;
    }
    current = { ...current, sections };
  }
  return current;
}

/** The per-section chars/4 split `estimateTokens` runs for a system message. */
function addSystemParts(system: SystemMessage, parts: Record<ContextCompositionKey, number>): void {
  const text = typeof system.content === "string"
    ? system.content
    : system.content.map((block) => (block.type === "text" ? block.text : "")).join("");
  // The base `content` is the leading prompt: the system prompt itself.
  parts.systemPrompt += Math.ceil(text.length / 4);
  for (const [name, value] of Object.entries(system.sections ?? {})) {
    if (!value) continue;
    parts[sectionCategory(name)] += Math.ceil(value.length / 4);
  }
  if (system.toolsAdded) parts.toolDefinitions += Math.ceil(JSON.stringify(system.toolsAdded).length / 4);
}

function addMessageParts(message: SessionMessage, parts: Record<ContextCompositionKey, number>): void {
  switch (message.role) {
    case "system":
      addSystemParts(message, parts);
      return;
    case "user":
      parts.userMessages += estimateTokens(message);
      return;
    case "assistant":
      for (const block of message.content) {
        if (block.type === "text") parts.assistantMessages += Math.ceil(block.text.length / 4);
        else if (block.type === "thinking") parts.assistantMessages += Math.ceil(block.thinking.length / 4);
        else if (block.type === "toolCall") {
          parts.toolCalls += Math.ceil((block.name.length + JSON.stringify(block.arguments).length) / 4);
        }
      }
      return;
    case "toolResult":
      parts.toolResults += estimateTokens(message);
      return;
    case "bashExecution":
      // A `!` command stays in context as its command and output, unless excluded.
      if (!message.excludeFromContext) {
        parts.toolResults += Math.ceil((message.command.length + message.output.length) / 4);
      }
      return;
    default:
      // Extension messages are injected into the context, not typed by the user.
      parts.injectedContext += estimateTokens(message);
  }
}

/** One message's own per-category estimate, so a window can weigh messages separately. */
function partsForMessage(message: SessionMessage): Record<ContextCompositionKey, number> {
  const parts = emptyParts();
  addMessageParts(message, parts);
  return parts;
}

/**
 * Attribute `total` to the message kinds that make up the live context.
 *
 * The projected history can be larger than the context the provider is billed
 * for: the session file keeps every message, while a request may carry a
 * compacted or pruned view of it. Scaling the whole history down describes
 * nothing real — it reports a system prompt of a few dozen tokens against tens
 * of thousands of live ones. So: the system prompt is charged in full (it is in
 * every request), and the rest of the budget is filled from the newest messages
 * backwards, since the oldest history is what a compaction drops. The message
 * straddling the boundary is charged for as much of it as fits.
 *
 * When everything fits — the ordinary case, where the projection *is* the
 * request — this yields exactly the whole-history split.
 */
function windowParts(messages: readonly SessionMessage[], total: number): Record<ContextCompositionKey, number> {
  const accumulated = emptyParts();
  let budget = total;
  for (const message of messages) {
    if (message.role !== "system") continue;
    const single = partsForMessage(message);
    for (const key of CONTEXT_COMPOSITION_KEYS) accumulated[key] += single[key];
    budget -= CONTEXT_COMPOSITION_KEYS.reduce((sum, key) => sum + single[key], 0);
  }
  for (let index = messages.length - 1; index >= 0 && budget > 0; index -= 1) {
    const message = messages[index];
    if (message.role === "system") continue;
    const single = partsForMessage(message);
    const size = CONTEXT_COMPOSITION_KEYS.reduce((sum, key) => sum + single[key], 0);
    if (size <= 0) continue;
    const weight = size <= budget ? 1 : budget / size;
    for (const key of CONTEXT_COMPOSITION_KEYS) accumulated[key] += single[key] * weight;
    budget -= Math.min(size, budget);
  }
  return accumulated;
}

/**
 * Turn the per-category counts into parts that sum to `total` exactly, keeping
 * their proportions. The largest part takes the rounding remainder so the ring
 * and its legend never disagree by a token.
 */
function toParts(raw: Record<ContextCompositionKey, number>, total: number | null): ContextCompositionPart[] {
  const present = CONTEXT_COMPOSITION_KEYS.filter((key) => raw[key] > 0);
  const summed = present.reduce((sum, key) => sum + raw[key], 0);
  const tokensFor = new Map<ContextCompositionKey, number>();
  if (total === null) {
    for (const key of present) tokensFor.set(key, Math.round(raw[key]));
  } else if (present.length === 1) {
    tokensFor.set(present[0], total);
  } else if (summed > 0) {
    let assigned = 0;
    let largest = present[0];
    for (const key of present) {
      if (raw[key] > raw[largest]) largest = key;
      const tokens = Math.round((raw[key] / summed) * total);
      tokensFor.set(key, tokens);
      assigned += tokens;
    }
    tokensFor.set(largest, (tokensFor.get(largest) ?? 0) + (total - assigned));
  }
  return present
    .map((key) => ({
      key,
      tokens: tokensFor.get(key) ?? 0,
      ratio: summed > 0 ? raw[key] / summed : 0,
    }))
    .sort((a, b) => b.tokens - a.tokens || CONTEXT_COMPOSITION_KEYS.indexOf(a.key) - CONTEXT_COMPOSITION_KEYS.indexOf(b.key));
}

function usageOf(entry: SessionEntry): Usage | undefined {
  if (entry.type === "compaction" || entry.type === "branch_summary" || entry.type === "usage") {
    return entry.usage as Usage | undefined;
  }
  if (entry.type !== "message") return undefined;
  if (entry.message.role === "assistant" || entry.message.role === "toolResult") {
    return (entry.message.usage as Usage | undefined) ?? undefined;
  }
  return undefined;
}

/**
 * Active time as one ordered list of bands, on the clock `activeMs` measures.
 *
 * The boundary rule is `computeSessionTotalActiveMs()`'s: a user message or a
 * user-run command ends human idle, and the gap that follows counts as active.
 * Each counted gap becomes one band, coloured by the entry that closed it, so
 * the bands tile the whole axis and add up to `timing.activeMs`.
 */
/**
 * Active time as one ordered list of bands, on the clock `activeMs` measures.
 *
 * The boundary rule is `computeSessionTotalActiveMs()`'s: a user message or a
 * user-run command ends human idle, and the gap that follows counts as active.
 * Each counted gap becomes one or more bands. A gap ending at a response is
 * split across that response's phases by the output it produced; a gap ending
 * at a tool result is the tool's own run.
 */
function computeTimingSpans(entries: readonly SessionEntry[]): ContextTimingSpan[] {
  const spans: ContextTimingSpan[] = [];
  let activeMs = 0;
  let previous: number | undefined;

  for (const entry of entries) {
    if (entry.type !== "message" && entry.type !== "compaction" && entry.type !== "branch_summary" && entry.type !== "custom_message") continue;
    const timestamp = Date.parse(entry.timestamp ?? "");
    if (!Number.isFinite(timestamp)) continue;

    const role = entry.type === "message" ? (entry.message as { role?: string }).role : undefined;
    if (role === "user" || role === "bashExecution") {
      previous = timestamp;
      continue;
    }

    if (previous !== undefined && timestamp > previous) {
      const delta = timestamp - previous;
      if (entry.type === "message" && entry.message.role === "assistant") {
        for (const part of splitResponse(delta, entry)) {
          spans.push({ kind: part.kind, start: activeMs, end: activeMs + part.ms });
          activeMs += part.ms;
        }
      } else {
        const kind: ContextTimingSpanKind = role === "toolResult" ? "tools" : "other";
        spans.push({ kind, start: activeMs, end: activeMs + delta });
        activeMs += delta;
      }
    }
    previous = timestamp;
  }

  return spans;
}

/**
 * A response's generation time, split by the output it produced.
 *
 * The weights are all token counts, so the parts are comparable: reasoning
 * tokens, answer tokens, and — since the provider streams arguments as content
 * before the tool ever runs — an assumed share per tool call. A response with
 * no reasoning and no tool calls is all answer, and the shares always sum to
 * `ms` so the strip stays gapless.
 */
function splitResponse(ms: number, entry: SessionEntry): { kind: ContextTimingSpanKind; ms: number }[] {
  if (entry.type !== "message" || entry.message.role !== "assistant") return [{ kind: "other", ms }];
  const usage = usageOf(entry);
  const reasoning = typeof usage?.reasoning === "number" ? usage.reasoning : 0;
  const output = typeof usage?.output === "number" ? usage.output : 0;
  let calls = 0;
  for (const block of entry.message.content) {
    if (block.type === "toolCall") calls += 1;
  }
  // Tool arguments are not tokenised as output, so one call is weighed as the
  // mean output of an answer block; a response with neither still counts as text.
  const answer = Math.max(0, output - reasoning);
  const argWeight = calls > 0 ? Math.max(answer, 1) * 0.15 * calls : 0;
  const weights: { kind: ContextTimingSpanKind; value: number }[] = [
    { kind: "reasoning", value: reasoning },
    { kind: "text", value: answer },
    { kind: "toolArg", value: argWeight },
  ];
  const total = weights.reduce((sum, weight) => sum + weight.value, 0);
  if (total <= 0) return [{ kind: "text", ms }];
  return weights
    .filter((weight) => weight.value > 0)
    .map((weight) => ({ kind: weight.kind, ms: (weight.value / total) * ms }));
}

function messageDurationMs(entry: SessionEntry): number | undefined {
  if (entry.type !== "message") return undefined;
  const duration = (entry.message as { durationMs?: unknown }).durationMs;
  return typeof duration === "number" && Number.isFinite(duration) ? duration : undefined;
}

function toolCallsOf(entry: SessionEntry): { name: string; arguments?: Record<string, unknown> }[] {
  if (entry.type !== "message" || entry.message.role !== "assistant") return [];
  const calls: { name: string; arguments?: Record<string, unknown> }[] = [];
  for (const block of entry.message.content) {
    if (block.type !== "toolCall") continue;
    calls.push({
      name: block.name,
      arguments: block.arguments && typeof block.arguments === "object"
        ? (block.arguments as Record<string, unknown>)
        : undefined,
    });
  }
  return calls;
}

/**
 * The active branch, oldest first — `SessionManager.getBranch()` computed from
 * the flat list, so a caller holding only entries can ask without a manager.
 */
export function sliceBranch(entries: readonly SessionEntry[], leafId: string): SessionEntry[] {
  const byId = new Map<string, SessionEntry>();
  for (const entry of entries) byId.set(entry.id, entry);
  const chain: SessionEntry[] = [];
  const seen = new Set<string>();
  let current: SessionEntry | undefined = byId.get(leafId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.push(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return chain.reverse();
}

/**
 * Pi's own context-token estimate (`estimateProjectedContextTokens`, which the
 * package does not export): the last response's billed prompt plus a chars/4
 * estimate of everything appended since. A context edit or compaction after
 * that response invalidates the usage, and the whole projection is estimated
 * from text instead — exactly the rule `getContextUsage()` follows.
 */
function estimateProjectedTokens(
  messages: readonly SessionMessage[],
  projectionEntries: readonly { sourceEntry: { id: string }; messages: readonly SessionMessage[] }[],
  branch: readonly SessionEntry[],
): number {
  let lastUsageIndex: number | null = null;
  let usageTokens = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant") continue;
    const usage = (message as { usage?: Usage }).usage;
    if (!usage) continue;
    const tokens = calculateContextTokens(usage as never);
    if (tokens <= 0) continue;
    lastUsageIndex = index;
    usageTokens = tokens;
    break;
  }

  if (lastUsageIndex !== null) {
    // Once a later edit or compaction rewrote the context, that usage is stale.
    let latestInvalidatingIndex = -1;
    for (let index = branch.length - 1; index >= 0; index -= 1) {
      const type = branch[index].type;
      if (type === "context_edit" || type === "compaction") { latestInvalidatingIndex = index; break; }
    }
    let usageEntryIndex = -1;
    let projectedIndex = 0;
    for (const entry of projectionEntries) {
      const next = projectedIndex + entry.messages.length;
      if (lastUsageIndex < next) {
        usageEntryIndex = branch.findIndex((item) => item.id === entry.sourceEntry.id);
        break;
      }
      projectedIndex = next;
    }
    if (usageEntryIndex > latestInvalidatingIndex) {
      let trailing = 0;
      for (let index = lastUsageIndex + 1; index < messages.length; index += 1) trailing += estimateTokens(messages[index]);
      return usageTokens + trailing;
    }
  }

  // No trusted usage: the current system prompt plus every other message.
  const system = currentSystemMessage(messages);
  let tokens = system ? estimateTokens(system) : 0;
  for (const message of messages) {
    if (message.role !== "system") tokens += estimateTokens(message);
  }
  return tokens;
}

export interface ContextStatsOptions {
  /** pi's compaction settings for this session, from its SettingsManager. */
  compaction?: ResolvedCompactionSettings;
  /** The model's window, resolved from the runtime: entries do not carry it. */
  contextWindow?: number | null;
  /** `computeSessionTotalActiveMs()` — passed in so the route's clock has one owner. */
  activeMs?: number;
}

/** Build the payload from a session's entries. Pure; same entries, same figures. */
export function computeContextStats(
  entries: readonly SessionEntry[],
  leafId: string | null,
  options: ContextStatsOptions = {},
): ContextStats {
  const branch = leafId === null ? [] : sliceBranch(entries, leafId);
  const projection = buildSessionProjection(entries as SessionEntry[], leafId);

  // --- The context as it stands --------------------------------------------
  // Two splits, from two different questions: `billedComposition` is lifetime
  // spend (every message ever in a request, at its share of the bill), while
  // `current.composition` is the window as it stands now.
  const rawParts = emptyParts();
  for (const message of projection.messages) addMessageParts(message, rawParts);
  const currentTokens = projection.messages.length > 0
    ? estimateProjectedTokens(projection.messages, projection.entries, branch)
    : null;

  // --- Counts over the branch ----------------------------------------------
  let turns = 0;
  let modelReplies = 0;
  let steps = 0;
  const events = { injected: 0, compacted: 0, pruned: 0 };
  const toolCounts = new Map<string, number>();
  const io = { userPrompts: 0, reads: 0, writes: 0, images: 0, commands: 0 };

  for (const entry of branch) {
    if (entry.type === "compaction") { events.compacted += 1; continue; }
    if (entry.type === "custom_message") { events.injected += 1; continue; }
    if (entry.type === "context_edit") { events.pruned += 1; continue; }
    if (entry.type !== "message") continue;

    if (entry.message.role === "user") {
      turns += 1;
      io.userPrompts += 1;
      if (Array.isArray(entry.message.content)) {
        for (const block of entry.message.content) if (block.type === "image") io.images += 1;
      }
      continue;
    }
    if (entry.message.role === "bashExecution") { io.commands += 1; continue; }
    if (entry.message.role !== "assistant") continue;

    modelReplies += 1;
    for (const call of toolCallsOf(entry)) {
      steps += 1;
      toolCounts.set(call.name, (toolCounts.get(call.name) ?? 0) + 1);
      if (call.name === "read") io.reads += 1;
      else if (call.name === "write") io.writes += 1;
      else if (call.name === "bash" || call.name === "powershell") io.commands += 1;
    }
  }

  // --- Billed, over the whole file -----------------------------------------
  const billed = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, cost: 0, cacheHitRate: null as number | null };
  for (const entry of entries) {
    const usage = usageOf(entry);
    if (!usage) continue;
    billed.input += usage.input ?? 0;
    billed.output += usage.output ?? 0;
    billed.cacheRead += usage.cacheRead ?? 0;
    billed.cacheWrite += usage.cacheWrite ?? 0;
    billed.cost += usage.cost?.total ?? 0;
  }
  billed.total = billed.input + billed.output + billed.cacheRead + billed.cacheWrite;
  const promptTotal = billed.input + billed.cacheRead + billed.cacheWrite;
  billed.cacheHitRate = promptTotal > 0 ? billed.cacheRead / promptTotal : null;

  // --- Timing ---------------------------------------------------------------
  let modelMs = 0;
  let toolMs = 0;
  // Counts for the legend's "· 419 blocks" figures; the durations themselves
  // come from `splitResponse()`, so the ring and the strip share one split.
  let textBlocks = 0;
  let reasoningBlocks = 0;
  let toolArgBlocks = 0;
  let toolResultCount = 0;

  for (const entry of entries) {
    if (entry.type !== "message") continue;
    const duration = messageDurationMs(entry);
    const role = entry.message.role;

    if (role === "toolResult") {
      if (duration !== undefined) toolMs += duration;
      toolResultCount += 1;
      continue;
    }
    if (role !== "assistant") continue;
    if (duration !== undefined) modelMs += duration;

    // A response's output is split across its blocks: reasoning blocks, text
    // blocks, and the arguments of its tool calls (which the provider streams
    // as content, not as tool execution).
    for (const block of entry.message.content) {
      if (block.type === "thinking") reasoningBlocks += 1;
      else if (block.type === "text") textBlocks += 1;
      else if (block.type === "toolCall") toolArgBlocks += 1;
    }
  }

  const activeMs = options.activeMs ?? 0;
  const outputSpeed = modelMs > 0 ? (billed.output / modelMs) * 1000 : null;
  const timingSpans = computeTimingSpans(entries);

  // dsh splits a response into time-to-first-token, reasoning, answer and tool
  // arguments. pi records one duration for the whole response, never when its
  // first token arrived, so TTFT is null rather than a guess; the rest is
  // `splitResponse()`'s same split, summed. The strip below uses that function
  // too, so the ring and the strip cannot disagree.
  const phases: ContextTiming["phases"] = {
    ttft: { ms: null, units: modelReplies, estimated: false },
    reasoning: { ms: modelMs > 0 ? 0 : null, units: reasoningBlocks, estimated: true },
    text: { ms: modelMs > 0 ? 0 : null, units: textBlocks, estimated: true },
    toolArg: { ms: modelMs > 0 ? 0 : null, units: toolArgBlocks, estimated: true },
    tools: { ms: toolMs, units: toolResultCount, estimated: false },
  };
  for (const entry of entries) {
    if (entry.type !== "message" || entry.message.role !== "assistant") continue;
    const duration = messageDurationMs(entry);
    if (duration === undefined) continue;
    for (const part of splitResponse(duration, entry)) {
      const phase = phases[part.kind as "reasoning" | "text" | "toolArg"];
      if (phase !== undefined) phase.ms = (phase.ms ?? 0) + part.ms;
    }
  }

  // --- Model, window, reserve ----------------------------------------------
  let lastAssistant: AssistantMessage | null = null;
  for (let index = entries.length - 1; index >= 0 && !lastAssistant; index -= 1) {
    const entry = entries[index];
    if (entry.type === "message" && entry.message.role === "assistant") lastAssistant = entry.message;
  }
  const model = lastAssistant && typeof lastAssistant.provider === "string" && typeof lastAssistant.model === "string"
    ? { provider: lastAssistant.provider, modelId: lastAssistant.model }
    : null;
  const contextWindow = options.contextWindow ?? null;
  const percent = currentTokens !== null && contextWindow ? (currentTokens / contextWindow) * 100 : null;

  const compaction: ResolvedCompactionSettings = options.compaction ?? DEFAULT_COMPACTION_SETTINGS;
  const reserve = {
    enabled: compaction.enabled,
    reserveTokens: compaction.reserveTokens,
    keepRecentTokens: compaction.keepRecentTokens,
    triggerTokens: contextWindow === null ? null : Math.max(0, contextWindow - compaction.reserveTokens),
  };

  // --- Timeline: one point per response that recorded usage -----------------
  // Walked once, accumulating the branch's composition as it grew, so each
  // point carries the context that request actually sent (dsh's ribbon needs
  // this per request). Anchored onto `promptTokens` so the ribbon's top edge is
  // the real prompt size, not an estimate of it.
  const timeline: ContextTimelinePoint[] = [];
  let previousPrompt = 0;
  const running = emptyParts();
  const timelineBranch = leafId === null ? [] : sliceBranch(entries, leafId);
  for (const branchEntry of timelineBranch) {
    if (branchEntry.type !== "message") continue;
    addMessageParts(branchEntry.message, running);
    if (branchEntry.message.role !== "assistant") continue;
    const usage = branchEntry.message.usage as Usage | undefined;
    if (!usage) continue;
    const promptTokens = (usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
    if (promptTokens <= 0) continue;
    const anchored = toParts(running, promptTokens);
    const parts = emptyParts();
    for (const part of anchored) parts[part.key] = part.tokens;
    timeline.push({
      index: timeline.length + 1,
      timestamp: branchEntry.timestamp ?? "",
      promptTokens,
      outputTokens: usage.output ?? 0,
      deltaTokens: promptTokens - previousPrompt,
      parts,
    });
    previousPrompt = promptTokens;
  }

  return {
    model,
    contextWindow,
    counts: { turns, modelReplies, steps },
    skillLoads: null,
    events,
    io,
    toolMix: [...toolCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    billed,
    billedComposition: toParts(rawParts, billed.total),
    timing: { modelMs, toolMs, activeMs, overheadMs: Math.max(0, activeMs - modelMs - toolMs), outputSpeed, phases },
    timingSpans,
    current: {
      tokens: currentTokens,
      contextWindow,
      percent,
      composition: toParts(
        currentTokens === null ? emptyParts() : windowParts(projection.messages, currentTokens),
        currentTokens,
      ),
    },
    reserve,
    timeline,
  };
}
