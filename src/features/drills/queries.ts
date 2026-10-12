import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { patterns } from "@/db/schema";
import { getDueItems } from "@/lib/srs";
import { templatesOf } from "@/features/patterns/language-fields";
import { getCustomTemplates } from "@/features/patterns/user-templates";
import { customFlags, effectiveTemplates } from "@/features/patterns/user-templates-core";
import type { Language } from "@/types";

export type DrillPattern = {
  id: string;
  slug: string;
  name: string;
  category: string;
  /** The template drilled in each language: the user's own if they have one, else the reference. */
  templates: Record<Language, string>;
  /** Which languages use the user's own template. */
  custom: Record<Language, boolean>;
};

/**
 * Patterns that can be drilled (at least one template), in learning order, with `userId`'s own
 * templates in place of the reference where they have one.
 */
export async function getDrillPatterns(userId: string): Promise<DrillPattern[]> {
  const [rows, customByPattern] = await Promise.all([
    db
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
    .orderBy(asc(patterns.orderIndex), asc(patterns.name)),
    getCustomTemplates(userId),
  ]);
  return rows
    .map(({ templateCpp, templatePython, templatePython2, ...r }) => {
      const custom = customByPattern.get(r.id) ?? {};
      return {
        ...r,
        templates: effectiveTemplates(templatesOf({ templateCpp, templatePython, templatePython2 }), custom),
        custom: customFlags(custom),
      };
    })
    .filter((r) => Object.values(r.templates).some((t) => t.trim()));
}

export type DueTemplate = { patternId: string; language: Language; due: Date };

/** The user's due template review items in every language, oldest due first. */
export async function getDueTemplates(userId: string): Promise<DueTemplate[]> {
  const items = await getDueItems(userId, { types: ["template"], limit: 200 });
  return items.flatMap((i) => (i.language ? [{ patternId: i.refId, language: i.language, due: i.due }] : []));
}
