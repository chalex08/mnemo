/**
 * Supported code languages. Safe to import from both server and client code.
 * The client-side `useLanguage()` hook lives in "@/lib/use-language" (client-only);
 * it is kept separate so this file stays importable from server components.
 *
 * Python 3 and Python 2 are separate languages: their templates, cards, review items and
 * mastery are tracked independently. The id "python" is Python 3 (it predates Python 2
 * support, so existing rows keep their meaning).
 */
export type Language = "cpp" | "python" | "python2";

export type LanguageInfo = {
  id: Language;
  /** Human-readable name, e.g. "C++". */
  displayName: string;
  /** Monaco editor language id. */
  monacoId: string;
  /** File extension without the dot. */
  extension: string;
  /** Preferred indentation width in the editor. */
  tabSize: number;
};

export const LANGUAGES: Record<Language, LanguageInfo> = {
  cpp: { id: "cpp", displayName: "C++", monacoId: "cpp", extension: "cpp", tabSize: 2 },
  python: {
    id: "python",
    displayName: "Python 3",
    monacoId: "python",
    extension: "py",
    tabSize: 4,
  },
  python2: {
    id: "python2",
    displayName: "Python 2",
    monacoId: "python",
    extension: "py",
    tabSize: 4,
  },
};

/** Every language, in display order. */
export const LANGUAGE_IDS = ["cpp", "python", "python2"] as const satisfies readonly Language[];

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGUAGE_IDS as readonly string[]).includes(value);
}

/** True for both Python versions (they share a tokenizer and editor mode). */
export function isPythonLanguage(language: Language): boolean {
  return language === "python" || language === "python2";
}

/** A record with one entry per language: `byLanguage(() => 0)` -> `{ cpp: 0, python: 0, python2: 0 }`. */
export function byLanguage<T>(value: (language: Language) => T): Record<Language, T> {
  return Object.fromEntries(LANGUAGE_IDS.map((l) => [l, value(l)])) as Record<Language, T>;
}
