import { describe, expect, it } from "vitest";
import patterns from "../../../content/patterns.json";
import type { Language } from "@/lib/language";
import { similarityPercent, stripComments, tokenize } from "./normalize";

type ContentPattern = { slug: string; templateCpp?: string; templatePython?: string; templatePython2?: string };

/** Regression checks of the seeded templates against the drill normaliser. */
describe.each(patterns as ContentPattern[])("$slug templates", (p) => {
  const cases: [Language, string][] = [
    ["cpp", p.templateCpp ?? ""],
    ["python", p.templatePython ?? ""],
    ["python2", p.templatePython2 ?? ""],
  ];

  it.each(cases)("%s: has a template and hiding comments keeps it a perfect match", (language, template) => {
    expect(template.trim()).not.toBe("");
    const stripped = stripComments(template, language);
    expect(similarityPercent(template, stripped, language)).toBe(100);
    expect(tokenize(stripped, language)).toEqual(tokenize(template, language));
    const commentMarker = language === "cpp" ? /\/\/|\/\*/ : /(^|\s)#/m;
    expect(stripped).not.toMatch(commentMarker);
  });
});
