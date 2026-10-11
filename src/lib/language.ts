/**
 * Supported code languages. Safe to import from both server and client code.
 * The client-side `useLanguage()` hook lives in "@/lib/use-language" (client-only);
 * it is kept separate so this file stays importable from server components.
 */
export type Language = "cpp" | "python";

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
    displayName: "Python",
    monacoId: "python",
    extension: "py",
    tabSize: 4,
  },
};

export const LANGUAGE_IDS = Object.keys(LANGUAGES) as Language[];

export function isLanguage(value: unknown): value is Language {
  return value === "cpp" || value === "python";
}
