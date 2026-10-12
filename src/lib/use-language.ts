"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import { LANGUAGES, type Language, type LanguageInfo } from "@/lib/language";
import { setPreferredLanguageAction } from "@/lib/settings/actions";

/** Value exposed by {@link useLanguage}. */
export type LanguageContextValue = {
  /** The user's current global language (C++, Python 3 or Python 2). */
  language: Language;
  /** Static metadata for `language` (display name, Monaco id, tab size…). */
  info: LanguageInfo;
  /**
   * Switch the global language. Updates instantly (optimistic) and persists via
   * `setPreferredLanguageAction`, so the choice follows the user across devices.
   * On failure the previous language is restored and an error toast is shown.
   */
  setLanguage: (language: Language) => void;
  /** True while the new preference is being saved. */
  isPending: boolean;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

/**
 * Provides the user's global language to client components. Rendered once by
 * the authenticated shell (`src/app/(app)/layout.tsx`) with the value from
 * `getUserSettings()`.
 */
export function LanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage: Language;
  children: React.ReactNode;
}) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);
  const [syncedInitial, setSyncedInitial] = useState<Language>(initialLanguage);
  const [isPending, startTransition] = useTransition();

  // If the server sends a different preference (e.g. changed on another
  // device / on the settings page and the layout re-rendered), adopt it.
  if (initialLanguage !== syncedInitial) {
    setSyncedInitial(initialLanguage);
    setLanguageState(initialLanguage);
  }

  const setLanguage = useCallback(
    (next: Language) => {
      if (next === language) return;
      const previous = language;
      setLanguageState(next);
      startTransition(async () => {
        try {
          await setPreferredLanguageAction(next);
        } catch {
          setLanguageState(previous);
          toast.error("Couldn't save your language preference. Please try again.");
        }
      });
    },
    [language],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ language, info: LANGUAGES[language], setLanguage, isPending }),
    [language, setLanguage, isPending],
  );

  return createElement(LanguageContext.Provider, { value }, children);
}

/**
 * Read (and change) the user's global language. Must be used inside the
 * authenticated app shell (any page under `src/app/(app)/`).
 *
 * @example
 * const { language, info, setLanguage } = useLanguage();
 * <CodeEditor language={language} value={code} onChange={setCode} />
 */
export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage() must be used inside <LanguageProvider>.");
  }
  return ctx;
}
