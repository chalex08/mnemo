/**
 * Custom ("my own") templates: reads and writes (server-only). Only ever reads or writes the
 * given user's rows; callers pass the signed-in user's id. See ./user-templates-core.ts.
 */
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { userTemplates } from "@/db/schema";
import type { Language } from "@/types";
import type { CustomTemplates } from "./user-templates-core";

/** The user's own templates, grouped by pattern id (optionally only for some patterns). */
export async function getCustomTemplates(userId: string, patternIds?: string[]): Promise<Map<string, CustomTemplates>> {
  if (patternIds && patternIds.length === 0) return new Map();
  const rows = await db
    .select({ patternId: userTemplates.patternId, language: userTemplates.language, code: userTemplates.code })
    .from(userTemplates)
    .where(
      and(eq(userTemplates.userId, userId), patternIds ? inArray(userTemplates.patternId, patternIds) : undefined),
    );
  const byPattern = new Map<string, CustomTemplates>();
  for (const r of rows) {
    const entry = byPattern.get(r.patternId) ?? {};
    entry[r.language] = r.code;
    byPattern.set(r.patternId, entry);
  }
  return byPattern;
}

/** Creates or replaces the user's own template for (pattern, language). */
export async function saveCustomTemplate(
  userId: string,
  input: { patternId: string; language: Language; code: string },
  now: Date = new Date(),
): Promise<void> {
  await db
    .insert(userTemplates)
    .values({ userId, patternId: input.patternId, language: input.language, code: input.code, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [userTemplates.userId, userTemplates.patternId, userTemplates.language],
      set: { code: input.code, updatedAt: now },
    });
}

/** Removes the user's own template for (pattern, language), so the reference applies again. */
export async function deleteCustomTemplate(userId: string, patternId: string, language: Language): Promise<boolean> {
  const deleted = await db
    .delete(userTemplates)
    .where(
      and(eq(userTemplates.userId, userId), eq(userTemplates.patternId, patternId), eq(userTemplates.language, language)),
    )
    .returning({ id: userTemplates.id });
  return deleted.length > 0;
}
