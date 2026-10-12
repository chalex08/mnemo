import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { patterns } from "@/db/schema";
import { getDueItems } from "@/lib/srs";
import { templatesOf } from "@/features/patterns/language-fields";
import type { Language } from "@/types";

export type DrillPattern = {
  id: string;
  slug: string;
  name: string;
  category: string;
  templates: Record<Language, string>;
};

/** Patterns that can be drilled (at least one template), in learning order. */
export async function getDrillPatterns(): Promise<DrillPattern[]> {
  const rows = await db
    .select({
      id: patterns.id,
      slug: patterns.slug,
      name: patterns.name,
      category: patterns.category,
      templateCpp: patterns.templateCpp,
      templatePython: patterns.templatePython,
      templatePython2: patterns.templatePython2,
    })
    .from(patterns)
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
  return rows
    .map(({ templateCpp, templatePython, templatePython2, ...r }) => ({
      ...r,
      templates: templatesOf({ templateCpp, templatePython, templatePython2 }),
    }))
    .filter((r) => Object.values(r.templates).some((t) => t.trim()));
}

export type DueTemplate = { patternId: string; language: Language; due: Date };

/** The user's due template review items in every language, oldest due first. */
export async function getDueTemplates(userId: string): Promise<DueTemplate[]> {
  const items = await getDueItems(userId, { types: ["template"], limit: 200 });
  return items.flatMap((i) => (i.language ? [{ patternId: i.refId, language: i.language, due: i.due }] : []));
}
