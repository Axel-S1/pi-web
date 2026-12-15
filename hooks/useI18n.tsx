"use client";

import { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import { translateMessage } from "@/lib/i18n/format";
import { enMessages } from "@/lib/i18n/messages/en";
import type { Locale, Translate, TranslationParams } from "@/lib/i18n/types";

const LOCALE_STORAGE_KEY = "pi-locale";
const defaultLocale: Locale = "en";

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
  supportedLocales: Array<{ id: Locale; label: string }>;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const SUPPORTED: Array<{ id: Locale; label: string }> = [{ id: "en", label: "English" }];

/**
 * English-only i18n provider. The context shape is kept so existing components
 * (`const { t, locale } = useI18n()`) need no changes; `locale` is always "en",
 * `supportedLocales` lists only English, and `setLocale` is a no-op. Any
 * `pi-locale` value an earlier build stored is removed on mount.
 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = "en";
    try {
      window.localStorage.removeItem(LOCALE_STORAGE_KEY);
    } catch {
      // Storage blocked: nothing to clean up.
    }
  }, []);

  const setLocale = useCallback((_next: Locale) => {
    document.documentElement.lang = "en";
  }, []);

  const t = useCallback(
    (key: string, params?: TranslationParams) => translateMessage("en", key, { en: enMessages }, params),
    [],
  );

  const value = useMemo(
    () => ({ locale: defaultLocale, setLocale, t, supportedLocales: SUPPORTED }),
    [setLocale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}
