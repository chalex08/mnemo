/**
 * Pure session planner for "Build a session" (feature 8). No DB, no "server-only": client-safe
 * and deterministic (no clock, no randomness) — the same input always yields the same plan.
 *
 * Rules, applied in order against a single time budget:
 *
 *  a. Budget = clamp(round(minutes), 1, 240) * 60 seconds (non-finite minutes -> 1).
 *  b. Language filter: for a single-language session ("cpp" / "python" / "python2"), only template/problem
 *     due items in that language are considered; flashcard/recognition items always pass.
 *     "both" considers every due item. Filtered-out items are not counted as skipped.
 *  c. Due reviews first, in the given order (oldest due first). Greedy: an item is added when its
 *     estimate (ESTIMATE_SECONDS) fits the remaining budget; otherwise it is skipped (counted in
 *     `skippedReviews`) and later, possibly cheaper, items are still tried.
 *     Template and problem reviews are one step each (`review:<reviewItemId>`, href from the item).
 *     All included flashcards collapse into ONE step ("review:flashcards") and all included
 *     recognition items into ONE step ("review:recognition"), with `count`, `reviewItemIds` and a
 *     summed estimate; each collapsed step sits where its first included item would have been.
 *  d. Then at most ONE accepted challenge, oldest `createdAt` first (ties: challengeId). Skipped
 *     when its language conflicts with a single-language session, when its problem is already in
 *     the plan as a due problem review, or when `newProblemSeconds` doesn't fit. Step language is
 *     challenge.language ?? (session "both" ? preferredLanguage : session language).
 *  e. Then ONE new problem from the next unmastered pattern in learning order (orderIndex asc,
 *     then slug). Single language L: the first pattern not mastered in L that has a candidate not
 *     attempted in L and not already in the plan. "both" (all languages): only the user's active
 *     languages count — preferredLanguage plus any language with mastery > 0 on some pattern — so
 *     a language the user never touched is not pushed on them. The first pattern unmastered in an
 *     active language; try the further-behind unmastered language first (lower mastery, tie ->
 *     preferredLanguage, then LANGUAGE_IDS order), then the others, then the next pattern.
 *     Candidates: easy < medium < hard, then title. Added only if `newProblemSeconds` fits
 *     (all candidates cost the same, so the first chosen candidate decides).
 *  f. Then a recognition sprint with the remaining time:
 *     count = min(floor(remaining / 30), MAX_SPRINT_ITEMS, recognitionPoolSize), added only when
 *     count >= MIN_SPRINT_ITEMS.
 *  g. totalSeconds = sum of step estimates, which never exceeds the budget.
 */
import type { Difficulty, Language, ReviewItemType } from "@/types";
import { LANGUAGE_IDS } from "@/lib/language";
import { problemHref as problemLink } from "@/lib/links";
import type {
  PlanLanguage,
  PlanStep,
  PlannerCandidateProblem,
  PlannerChallenge,
  PlannerDueItem,
  PlannerInput,
  PlannerPattern,
  SessionPlan,
} from "./plan-types";

/** Estimated seconds per review item type ("problem" = a problem redo). */
export const ESTIMATE_SECONDS: Record<ReviewItemType, number> = {
  flashcard: 20,
  recognition: 30,
  template: 180,
  problem: 900,
};

export const RECOGNITION_SPRINT_ITEM_SECONDS = 30;
export const MIN_SPRINT_ITEMS = 4;
export const MAX_SPRINT_ITEMS = 20;

export const MIN_SESSION_MINUTES = 1;
export const MAX_SESSION_MINUTES = 240;

const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

const REVIEW_DETAIL: Record<ReviewItemType, string> = {
  flashcard: "Flashcard",
  recognition: "Recognition",
  template: "Template review",
  problem: "Problem redo",
};

/** Budget in seconds for a requested number of minutes (rule a). */
export function budgetSecondsFor(minutes: number): number {
  const m = Number.isFinite(minutes) ? Math.round(minutes) : MIN_SESSION_MINUTES;
  return Math.min(MAX_SESSION_MINUTES, Math.max(MIN_SESSION_MINUTES, m)) * 60;
}

/** Link to the template drill for a pattern, launched from /today. */
export function templateHref(slug: string, lang: Language): string {
  return `/drills?pattern=${encodeURIComponent(slug)}&language=${lang}&from=today`;
}

/** Link to a problem workspace, launched from /today. */
export function problemHref(slug: string, lang: Language): string {
  return problemLink(slug, { language: lang, from: "today" });
}

/** Link to a challenge's problem workspace, launched from /today. */
export function challengeHref(slug: string, lang: Language, challengeId: string): string {
  return problemLink(slug, { language: lang, challengeId, from: "today" });
}

/** Human estimate: "20s", "3 min", "1 h", "1 h 5 min". */
export function formatEstimate(seconds: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  if (s < 60) return `${s}s`;
  const totalMin = Math.round(s / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function passesLanguage(item: PlannerDueItem, language: PlanLanguage): boolean {
  if (language === "both") return true;
  if (item.itemType === "flashcard" || item.itemType === "recognition") return true;
  return item.language === language;
}

type ReviewResult = { steps: PlanStep[]; used: number; skipped: number };

function planReviews(due: PlannerDueItem[], language: PlanLanguage, budget: number): ReviewResult {
  const steps: PlanStep[] = [];
  let used = 0;
  let skipped = 0;
  let flashcards: PlanStep | null = null;
  let recognition: PlanStep | null = null;

  for (const item of due) {
    if (!passesLanguage(item, language)) continue;
    const cost = ESTIMATE_SECONDS[item.itemType];
    if (used + cost > budget) {
      skipped += 1;
      continue;
    }
    used += cost;

    if (item.itemType === "flashcard" || item.itemType === "recognition") {
      const isFlash = item.itemType === "flashcard";
      let group: PlanStep | null = isFlash ? flashcards : recognition;
      if (!group) {
        group = {
          id: isFlash ? "review:flashcards" : "review:recognition",
          kind: "review",
          title: "",
          detail: REVIEW_DETAIL[item.itemType],
          href: null,
          language: null,
          estimateSeconds: 0,
          itemType: item.itemType,
          count: 0,
          reviewItemIds: [],
        };
        steps.push(group);
        if (isFlash) flashcards = group;
        else recognition = group;
      }
      group.count = (group.count ?? 0) + 1;
      group.reviewItemIds!.push(item.reviewItemId);
      group.estimateSeconds += cost;
      continue;
    }

    steps.push({
      id: `review:${item.reviewItemId}`,
      kind: "review",
      title: item.title,
      detail: REVIEW_DETAIL[item.itemType],
      href: item.href,
      language: item.language,
      estimateSeconds: cost,
      reviewItemId: item.reviewItemId,
      itemType: item.itemType,
      refId: item.refId,
    });
  }

  if (flashcards) {
    const n = flashcards.count ?? 0;
    flashcards.title = `Review ${n} ${plural(n, "flashcard", "flashcards")}`;
  }
  if (recognition) {
    const n = recognition.count ?? 0;
    recognition.title = `Review ${n} recognition ${plural(n, "item", "items")}`;
  }

  return { steps, used, skipped };
}

function pickChallenge(
  challenges: PlannerChallenge[],
  input: PlannerInput,
  plannedProblemIds: Set<string>,
  remaining: number,
): PlanStep | null {
  if (input.newProblemSeconds > remaining) return null;
  const sorted = [...challenges].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() ||
      (a.challengeId < b.challengeId ? -1 : a.challengeId > b.challengeId ? 1 : 0),
  );
  for (const c of sorted) {
    if (input.language !== "both" && c.language !== null && c.language !== input.language) continue;
    if (plannedProblemIds.has(c.problemId)) continue;
    const lang: Language =
      c.language ?? (input.language === "both" ? input.preferredLanguage : input.language);
    return {
      id: `challenge:${c.challengeId}`,
      kind: "challenge",
      title: c.title,
      detail: `Challenge from ${c.fromDisplayName}`,
      href: challengeHref(c.slug, lang, c.challengeId),
      language: lang,
      estimateSeconds: input.newProblemSeconds,
      problemId: c.problemId,
      challengeId: c.challengeId,
    };
  }
  return null;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortCandidates(problems: PlannerCandidateProblem[]): PlannerCandidateProblem[] {
  return [...problems].sort(
    (a, b) =>
      DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty] ||
      compareText(a.title, b.title) ||
      compareText(a.problemId, b.problemId),
  );
}

/** Languages a "both" session plans new problems in: the preferred one plus any with progress. */
export function activeLanguages(input: Pick<PlannerInput, "preferredLanguage" | "patterns">): Language[] {
  const preferred = input.preferredLanguage;
  const others = LANGUAGE_IDS.filter((l) => l !== preferred && input.patterns.some((p) => p.mastery[l] > 0));
  return [preferred, ...others];
}

function languagesToTry(pattern: PlannerPattern, input: PlannerInput, active: Language[]): Language[] {
  if (input.language !== "both") {
    return pattern.mastered[input.language] ? [] : [input.language];
  }
  const unmastered = active.filter((l) => !pattern.mastered[l]);
  // Stable sort keeps preferred first on ties.
  return unmastered.sort((a, b) => pattern.mastery[a] - pattern.mastery[b]);
}

function pickNewProblem(
  input: PlannerInput,
  plannedProblemIds: Set<string>,
  remaining: number,
): PlanStep | null {
  if (input.newProblemSeconds > remaining) return null;
  const patterns = [...input.patterns].sort(
    (a, b) => a.orderIndex - b.orderIndex || compareText(a.slug, b.slug),
  );
  const active = activeLanguages(input);
  for (const pattern of patterns) {
    const langs = languagesToTry(pattern, input, active);
    if (langs.length === 0) continue;
    const candidates = sortCandidates(pattern.problems);
    for (const lang of langs) {
      const pick = candidates.find(
        (p) => !p.attemptedLanguages.includes(lang) && !plannedProblemIds.has(p.problemId),
      );
      if (pick) {
        return {
          id: `new:${pick.problemId}:${lang}`,
          kind: "new_problem",
          title: pick.title,
          detail: `Next pattern: ${pattern.name}`,
          href: problemHref(pick.slug, lang),
          language: lang,
          estimateSeconds: input.newProblemSeconds,
          problemId: pick.problemId,
          patternId: pattern.patternId,
        };
      }
    }
  }
  return null;
}

/** Build a session plan from the user's due items, challenges and pattern progress. */
export function planSession(input: PlannerInput): SessionPlan {
  const budgetSeconds = budgetSecondsFor(input.minutes);

  const reviews = planReviews(input.due, input.language, budgetSeconds);
  const steps = [...reviews.steps];
  let used = reviews.used;

  const plannedProblemIds = new Set<string>();
  for (const s of steps) {
    if (s.itemType === "problem" && s.refId) plannedProblemIds.add(s.refId);
  }

  const challenge = pickChallenge(input.challenges, input, plannedProblemIds, budgetSeconds - used);
  if (challenge) {
    steps.push(challenge);
    used += challenge.estimateSeconds;
    plannedProblemIds.add(challenge.problemId!);
  }

  const fresh = pickNewProblem(input, plannedProblemIds, budgetSeconds - used);
  if (fresh) {
    steps.push(fresh);
    used += fresh.estimateSeconds;
  }

  const remaining = budgetSeconds - used;
  const count = Math.min(
    Math.floor(remaining / RECOGNITION_SPRINT_ITEM_SECONDS),
    MAX_SPRINT_ITEMS,
    Math.max(0, Math.floor(input.recognitionPoolSize)),
  );
  if (count >= MIN_SPRINT_ITEMS) {
    const estimate = count * RECOGNITION_SPRINT_ITEM_SECONDS;
    steps.push({
      id: "sprint",
      kind: "recognition_sprint",
      title: `Recognition sprint (${count} items)`,
      detail: "Name the pattern from the problem statement",
      href: null,
      language: null,
      estimateSeconds: estimate,
      count,
    });
    used += estimate;
  }

  return {
    budgetSeconds,
    totalSeconds: used,
    steps,
    skippedReviews: reviews.skipped,
  };
}
