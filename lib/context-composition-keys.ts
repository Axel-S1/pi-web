/**
 * The composition categories, in the order the ring draws them.
 *
 * Kept in its own module so the panel can import the ORDER without pulling in
 * `session-context-stats.ts`, which reaches pi's session classes and cannot be
 * bundled for the browser.
 */
export const CONTEXT_COMPOSITION_KEYS = [
  "systemPrompt",
  "toolDefinitions",
  "userMessages",
  "injectedContext",
  "skillInjection",
  "toolCalls",
  "assistantMessages",
  "toolResults",
] as const;

export type ContextCompositionKey = (typeof CONTEXT_COMPOSITION_KEYS)[number];
