import type { Locale, TranslationParams } from "./types";

type MessagesByLocale = Record<string, Record<string, string>>;

/** English is the only locale; any other tag still resolves to English. */
export const DEFAULT_LOCALE: Locale = "en";

/** Replace {placeholder} tokens in a message. */
export function interpolateMessage(message: string, params: TranslationParams = {}): string {
  return message.replace(/\{([\w.-]+)\}/g, (token, name: string) => {
    const value = params[name];
    return value === undefined ? token : String(value);
  });
}

/**
 * Translate a key from the English pack. `locale`/`messages` are accepted for
 * API compatibility with earlier multi-locale callers and ignored: English is
 * the only pack, and a key missing from it returns the key itself.
 */
export function translateMessage(
  _locale: Locale | string,
  key: string,
  _messages?: MessagesByLocale,
  params: TranslationParams = {},
): string {
  const message: string | undefined = _messages?.[_locale]?.[key] ?? _messages?.en?.[key];
  if (message === undefined) {
    if (process.env.NODE_ENV !== "production") console.warn(`[i18n] Missing translation: ${key}`);
    return key;
  }
  return interpolateMessage(message, params);
}

/** Each unit, its length in ms, and the rounded count that moves on to the next unit. */
const RELATIVE_TIME_UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number, number]> = [
  ["second", 1_000, 60],
  ["minute", 60_000, 60],
  ["hour", 3_600_000, 24],
  ["day", 86_400_000, Number.POSITIVE_INFINITY],
];

/** Format a relative time in English. */
export function formatRelativeTime(date: Date | string, _locale?: Locale | string, now = new Date()): string {
  const target = date instanceof Date ? date : new Date(date);
  const diffMs = target.getTime() - now.getTime();
  const [unit, divisor] = RELATIVE_TIME_UNITS.find(([, unitMs, limit]) => Math.abs(Math.round(diffMs / unitMs)) < limit)
    ?? RELATIVE_TIME_UNITS[RELATIVE_TIME_UNITS.length - 1];
  const value = Math.round(diffMs / divisor);
  return new Intl.RelativeTimeFormat("en", { numeric: "always" }).format(value, unit);
}

/** Today shows the clock time; earlier times use relative time. */
export function formatUpdatedTime(timestamp: number, _locale?: Locale | string, now = new Date()): string {
  const target = new Date(timestamp);
  if (Number.isNaN(target.getTime())) return "";
  const isToday = target.getFullYear() === now.getFullYear()
    && target.getMonth() === now.getMonth()
    && target.getDate() === now.getDate();
  if (isToday) return target.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" });
  return formatRelativeTime(target, "en", now);
}

const SHORT_TIME_UNITS = { now: "now", minute: "m", hour: "h", day: "d", week: "w", month: "mo", year: "y" } as const;

/** Compact sidebar relative time ("5m", "2h"). Future dates count as "now", invalid dates are "". */
export function formatShortRelativeTime(date: Date | string, _locale?: Locale | string, now = new Date()): string {
  const target = date instanceof Date ? date : new Date(date);
  const elapsedMs = now.getTime() - target.getTime();
  if (Number.isNaN(elapsedMs)) return "";
  const units = SHORT_TIME_UNITS;
  const elapsed = Math.max(0, elapsedMs);
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return units.now;
  if (minutes < 60) return `${minutes}${units.minute}`;
  const hours = Math.floor(elapsed / 3_600_000);
  if (hours < 24) return `${hours}${units.hour}`;
  const days = Math.floor(elapsed / 86_400_000);
  if (days < 7) return `${days}${units.day}`;
  if (days < 30) return `${Math.floor(days / 7)}${units.week}`;
  if (days < 365) return `${Math.max(1, Math.floor(days / 30))}${units.month}`;
  return `${Math.floor(days / 365)}${units.year}`;
}

export function getSupportedLocales(): Locale[] {
  return ["en"];
}

export function resolveBrowserLocale(_languages: readonly string[]): Locale {
  return "en";
}
