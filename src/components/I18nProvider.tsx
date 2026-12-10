"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  SUPPORTED_LOCALES,
  getDictionary,
  normalizeLocale,
  type LocaleCode,
  type LocaleMeta,
  type TranslationDictionary,
} from "@/lib/i18n";

interface I18nContextValue {
  locale: LocaleCode;
  setLocale: (next: LocaleCode) => void;
  t: TranslationDictionary;
  locales: LocaleMeta[];
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  t: getDictionary("en"),
  locales: SUPPORTED_LOCALES,
});

const STORAGE_KEY = "tailguard-locale";

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>("en");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get("lang");
    let resolved: LocaleCode = "en";

    if (urlLang) {
      resolved = normalizeLocale(urlLang);
    } else {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) resolved = normalizeLocale(stored);
      } catch {
        // Ignore storage access errors
      }
    }

    setLocaleState(resolved);
    document.documentElement.lang = resolved;
  }, []);

  function setLocale(next: LocaleCode) {
    setLocaleState(next);
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
    }
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (next === "en") {
        params.delete("lang");
      } else {
        params.set("lang", next);
      }
      const qs = params.toString();
      const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      window.history.replaceState(null, "", nextUrl);
    }
  }

  const t = getDictionary(locale);

  return (
    <I18nContext.Provider value={{ locale, setLocale, t, locales: SUPPORTED_LOCALES }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function LanguageSwitcher() {
  const { locale, setLocale, t, locales } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentMeta = locales.find((l) => l.code === locale) ?? locales[0];

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t.header.languageLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-rule-strong bg-well px-2.5 py-1.5 font-mono text-[11px] font-medium text-ink transition hover:bg-well-hover"
      >
        <svg
          className="h-3.5 w-3.5 text-ink-secondary"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
        <span>{currentMeta.shortLabel}</span>
        <svg
          className={`h-3 w-3 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t.header.languageLabel}
          className="dropdown-surface absolute right-0 top-full z-50 mt-1.5 w-52 overflow-hidden rounded-[4px] border border-rule-strong bg-sheet py-1"
        >
          <div className="max-h-80 divide-y divide-rule/60 overflow-y-auto">
            {locales.map((item) => {
              const active = item.code === locale;
              return (
                <button
                  key={item.code}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    setLocale(item.code);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                    active
                      ? "bg-brand-soft font-semibold text-brand"
                      : "text-ink hover:bg-well"
                  }`}
                >
                  <span className="truncate">{item.nativeName}</span>
                  <span className="shrink-0 font-mono text-[10px] uppercase text-ink-muted">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
