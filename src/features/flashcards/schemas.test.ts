import { describe, expect, it } from "vitest";
import {
  browseHref,
  escapeLike,
  flashcardInputSchema,
  flashcardUpdateSchema,
  parseBrowseParams,
  parseStudyParams,
  reviewInputSchema,
  studyHref,
} from "./schemas";

const base = { front: "Front", back: "Back" };

describe("flashcardInputSchema", () => {
  it("requires a language for syntax cards", () => {
    const r = flashcardInputSchema.safeParse({ ...base, deck: "syntax" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["language"]);
    expect(flashcardInputSchema.parse({ ...base, deck: "syntax", language: "python" }).language).toBe("python");
  });

  it("forbids a language on trigger / complexity cards", () => {
    expect(flashcardInputSchema.safeParse({ ...base, deck: "trigger", language: "cpp" }).success).toBe(false);
    expect(flashcardInputSchema.safeParse({ ...base, deck: "complexity", language: "python" }).success).toBe(false);
    const ok = flashcardInputSchema.parse({ ...base, deck: "complexity", language: null });
    expect(ok.language).toBeNull();
    expect(flashcardInputSchema.parse({ ...base, deck: "trigger" }).language).toBeNull();
  });

  it("trims and requires front/back, normalizes patternId", () => {
    expect(flashcardInputSchema.safeParse({ deck: "trigger", front: "   ", back: "b" }).success).toBe(false);
    const parsed = flashcardInputSchema.parse({ deck: "trigger", front: "  f ", back: " b ", patternId: "" });
    expect(parsed).toEqual({ deck: "trigger", language: null, front: "f", back: "b", patternId: null });
    expect(flashcardInputSchema.safeParse({ ...base, deck: "trigger", patternId: "nope" }).success).toBe(false);
  });

  it("rejects unknown keys (e.g. a client-supplied owner)", () => {
    expect(flashcardInputSchema.safeParse({ ...base, deck: "trigger", createdBy: crypto.randomUUID() }).success).toBe(
      false,
    );
  });

  it("update schema needs a uuid id and applies the same language rule", () => {
    expect(flashcardUpdateSchema.safeParse({ ...base, deck: "trigger", id: "x" }).success).toBe(false);
    expect(flashcardUpdateSchema.safeParse({ ...base, deck: "syntax", id: crypto.randomUUID() }).success).toBe(false);
    expect(flashcardUpdateSchema.safeParse({ ...base, deck: "trigger", id: crypto.randomUUID() }).success).toBe(true);
  });
});

describe("reviewInputSchema", () => {
  it("validates rating and clamps duration", () => {
    const id = crypto.randomUUID();
    expect(reviewInputSchema.parse({ cardId: id, rating: "good", durationMs: -5 }).durationMs).toBe(0);
    expect(reviewInputSchema.parse({ cardId: id, rating: "good", durationMs: 1e12 }).durationMs).toBe(1_800_000);
    expect(reviewInputSchema.safeParse({ cardId: id, rating: "perfect", durationMs: 1 }).success).toBe(false);
  });
});

describe("search params", () => {
  it("parses study params leniently", () => {
    expect(parseStudyParams({})).toEqual({ deck: "all", language: null, mine: false, includeNew: true });
    expect(parseStudyParams({ deck: "syntax", language: "python", mine: "1", new: "0" })).toEqual({
      deck: "syntax",
      language: "python",
      mine: true,
      includeNew: false,
    });
    expect(parseStudyParams({ deck: "bogus", language: "java" })).toMatchObject({ deck: "all", language: null });
  });

  it("parses browse params and round-trips hrefs", () => {
    const p = parseBrowseParams({ q: "  heap ", deck: "syntax", lang: "neutral", mine: "1", page: "3" });
    expect(p).toEqual({ q: "heap", deck: "syntax", lang: "neutral", mine: true, page: 3 });
    expect(parseBrowseParams({ page: "-2", deck: "x" })).toMatchObject({ page: 1, deck: "all" });
    expect(browseHref({ q: "a b", page: 1 })).toBe("/flashcards/browse?q=a+b");
    expect(studyHref({ deck: "all", language: "both", includeNew: false })).toBe(
      "/flashcards/study?deck=all&language=both&new=0",
    );
  });

  it("escapes LIKE wildcards", () => {
    expect(escapeLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });
});
