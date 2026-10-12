/**
 * Pattern mastery for one or more users, in the social pages' shape. A thin adapter over the one
 * shared definition, computeMasteryByViewForUsers in @/lib/mastery (one batch of queries for any
 * number of users). Server-only. Callers must already have checked canViewUserData for every
 * user id they pass.
 */
import "server-only";
import { byLanguage } from "@/lib/language";
import { computeMasteryByViewForUsers, type MasteryByView } from "@/lib/mastery";
import type { PatternMastery } from "./mastery-core";

export type { PatternMastery, MasteryView } from "./mastery-core";

/** Maps the shared per-view lists to one row per pattern (scores 0–1). */
export function toSocialMastery(byView: MasteryByView): PatternMastery[] {
  return byView.combined.map((c, i) => ({
    patternId: c.patternId,
    slug: c.slug,
    name: c.name,
    category: c.category,
    ...byLanguage((l) => byView[l][i].score / 100),
    combined: c.score / 100,
    mastered: { ...byLanguage((l) => byView[l][i].mastered), combined: c.mastered },
  }));
}

/** Mastery of every pattern (ordered like the patterns page) for each user id. */
export async function computeMasteryForUsers(userIds: string[]): Promise<Map<string, PatternMastery[]>> {
  const byUser = await computeMasteryByViewForUsers(userIds);
  return new Map([...byUser].map(([id, byView]) => [id, toSocialMastery(byView)]));
}

export async function computeMastery(userId: string): Promise<PatternMastery[]> {
  return (await computeMasteryForUsers([userId])).get(userId) ?? [];
}
