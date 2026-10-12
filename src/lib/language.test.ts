import { describe, expect, it } from "vitest";
import { LANGUAGE_IDS, LANGUAGES, byLanguage, isLanguage, isPythonLanguage } from "./language";

describe("languages", () => {
  it("treats Python 3 and Python 2 as separate languages", () => {
    expect(LANGUAGE_IDS).toEqual(["cpp", "python", "python2"]);
    expect(LANGUAGES.python.displayName).toBe("Python 3");
    expect(LANGUAGES.python2.displayName).toBe("Python 2");
    expect(LANGUAGES.python2.monacoId).toBe("python");
  });

  it("recognises language ids", () => {
    expect(isLanguage("python2")).toBe(true);
    expect(isLanguage("python3")).toBe(false);
    expect(isLanguage(null)).toBe(false);
    expect(isPythonLanguage("python2")).toBe(true);
    expect(isPythonLanguage("cpp")).toBe(false);
  });

  it("builds a record per language", () => {
    expect(byLanguage((l) => l.length)).toEqual({ cpp: 3, python: 6, python2: 7 });
  });
});
