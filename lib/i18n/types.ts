import type { enMessages } from "./messages/en";

/** The UI is English-only. */
export type Locale = "en";

/** A message key: one of the English pack's. */
export type MessageKey = keyof typeof enMessages;

/** Interpolation params for a message. */
export type TranslationParams = Record<string, string | number>;

/** A `t()` function: a message key and its interpolation params to the English text. */
export type Translate = (key: MessageKey, params?: TranslationParams) => string;
