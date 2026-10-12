/**
 * Mock-assessment DB access. Server-only; every function is scoped by the caller's userId.
 * SRS, study time and feed events are NOT handled here (see actions.ts).
 */
import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { attempts, mockSessions, patterns, problemPatterns, problems } from "@/db/schema";
import { byLanguage, type Language } from "@/lib/language";
import type { Attempt, AttemptOutcome, Difficulty, MockResult, MockSession } from "@/types";

import { upsertResult, type MockSource, type SelectionCandidate } from "./core";

/** No attempts row by this user in this language for the problem. */
function unattemptedBy(userId: string, language: Language) {
  return sql`not exists (select 1 from ${attempts} where ${attempts.problemId} = ${problems.id} and ${attempts.userId} = ${userId} and ${attempts.language} = ${language})`;
}

// ---------------------------------------------------------------------------
// Configuration / selection
// ---------------------------------------------------------------------------

export type ProblemCounts = { total: number; unattempted: Record<Language, number> };

/** Problem counts for the configure screen (one query). */
export async function getProblemCounts(userId: string): Promise<ProblemCounts> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      cpp: sql<number>`(count(*) filter (where ${unattemptedBy(userId, "cpp")}))::int`,
      python: sql<number>`(count(*) filter (where ${unattemptedBy(userId, "python")}))::int`,
      python2: sql<number>`(count(*) filter (where ${unattemptedBy(userId, "python2")}))::int`,
    })
    .from(problems);
  return {
    total: row?.total ?? 0,
    unattempted: byLanguage((l) => row?.[l] ?? 0),
  };
}

export async function getSelectionCandidates(
  userId: string,
  language: Language,
  source: MockSource,
): Promise<SelectionCandidate[]> {
  return db
    .select({ id: problems.id, difficulty: problems.difficulty })
    .from(problems)
    .where(source === "unattempted" ? unattemptedBy(userId, language) : undefined);
}

export async function insertMock(
  userId: string,
  values: { language: Language; timeLimitMinutes: number; problemIds: string[] },
): Promise<MockSession> {
  const [row] = await db
    .insert(mockSessions)
    .values({ userId, ...values, results: [] })
    .returning();
  return row;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** The mock if it belongs to `userId`, else null. */
export async function getMockForUser(userId: string, mockId: string): Promise<MockSession | null> {
  const [row] = await db
    .select()
    .from(mockSessions)
    .where(and(eq(mockSessions.id, mockId), eq(mockSessions.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Most recently started unfinished mock, if any. */
export async function getActiveMock(userId: string): Promise<MockSession | null> {
  const [row] = await db
    .select()
    .from(mockSessions)
    .where(and(eq(mockSessions.userId, userId), isNull(mockSessions.endedAt)))
    .orderBy(desc(mockSessions.startedAt))
    .limit(1);
  return row ?? null;
}

export type FinishedMock = Pick<
  MockSession,
  "id" | "language" | "startedAt" | "endedAt" | "timeLimitMinutes" | "problemIds" | "results"
>;

const finishedColumns = {
  id: mockSessions.id,
  language: mockSessions.language,
  startedAt: mockSessions.startedAt,
  endedAt: mockSessions.endedAt,
  timeLimitMinutes: mockSessions.timeLimitMinutes,
  problemIds: mockSessions.problemIds,
  results: mockSessions.results,
};

/** Finished mocks, newest first, one page (fetches pageSize + 1 to know if there is more). */
export async function getMockHistory(
  userId: string,
  opts: { page: number; pageSize: number },
): Promise<{ items: FinishedMock[]; hasMore: boolean }> {
  const page = Math.max(1, Math.floor(opts.page));
  const rows = await db
    .select(finishedColumns)
    .from(mockSessions)
    .where(and(eq(mockSessions.userId, userId), isNotNull(mockSessions.endedAt)))
    .orderBy(desc(mockSessions.startedAt), desc(mockSessions.id))
    .limit(opts.pageSize + 1)
    .offset((page - 1) * opts.pageSize);
  return { items: rows.slice(0, opts.pageSize), hasMore: rows.length > opts.pageSize };
}

/** The latest `limit` finished mocks, oldest first (for the chart). */
export async function getRecentFinishedMocks(userId: string, limit = 20): Promise<FinishedMock[]> {
  const rows = await db
    .select(finishedColumns)
    .from(mockSessions)
    .where(and(eq(mockSessions.userId, userId), isNotNull(mockSessions.endedAt)))
    .orderBy(desc(mockSessions.startedAt))
    .limit(limit);
  return rows.reverse();
}

/** Problem fields safe to show DURING a mock (no patterns). Ordered like `problemIds`. */
export type MockProblem = { id: string; slug: string; title: string; url: string; difficulty: Difficulty; summary: string };

export async function getMockProblems(problemIds: readonly string[]): Promise<MockProblem[]> {
  if (problemIds.length === 0) return [];
  const rows = await db
    .select({
      id: problems.id,
      slug: problems.slug,
      title: problems.title,
      url: problems.url,
      difficulty: problems.difficulty,
      summary: problems.summary,
    })
    .from(problems)
    .where(inArray(problems.id, [...problemIds]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return problemIds.flatMap((id) => {
    const p = byId.get(id);
    return p ? [p] : [];
  });
}

export type PatternRef = { id: string; slug: string; name: string };

/** Patterns per problem (debrief only). */
export async function getPatternsForProblems(problemIds: readonly string[]): Promise<Map<string, PatternRef[]>> {
  const map = new Map<string, PatternRef[]>();
  if (problemIds.length === 0) return map;
  const rows = await db
    .select({ problemId: problemPatterns.problemId, id: patterns.id, slug: patterns.slug, name: patterns.name })
    .from(problemPatterns)
    .innerJoin(patterns, eq(patterns.id, problemPatterns.patternId))
    .where(inArray(problemPatterns.problemId, [...problemIds]))
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
  for (const { problemId, ...p } of rows) {
    const list = map.get(problemId) ?? [];
    list.push(p);
    map.set(problemId, list);
  }
  return map;
}

export async function getAllPatternOptions(): Promise<PatternRef[]> {
  return db
    .select({ id: patterns.id, slug: patterns.slug, name: patterns.name })
    .from(patterns)
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
}

/** The user's mock attempts with these ids. */
export async function getMockAttempts(userId: string, attemptIds: readonly string[]): Promise<Attempt[]> {
  if (attemptIds.length === 0) return [];
  return db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.isMock, true), inArray(attempts.id, [...attemptIds])));
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export class MockError extends Error {}

/**
 * Creates (or, if already saved, updates) the attempt for one problem of an active mock and
 * records it in mock_sessions.results. Locks the mock row so concurrent saves/finish serialize.
 */
export async function saveMockProblem(
  userId: string,
  input: {
    mockId: string;
    problemId: string;
    outcome: AttemptOutcome;
    code: string;
    durationSeconds: number;
  },
  now: Date = new Date(),
): Promise<{ attemptId: string; results: MockResult[] }> {
  return db.transaction(async (tx) => {
    const [mock] = await tx
      .select()
      .from(mockSessions)
      .where(and(eq(mockSessions.id, input.mockId), eq(mockSessions.userId, userId)))
      .for("update");
    if (!mock) throw new MockError("Mock not found");
    if (mock.endedAt) throw new MockError("This mock has already finished");
    if (!mock.problemIds.includes(input.problemId)) throw new MockError("Problem is not part of this mock");

    const existing = mock.results.find((r) => r.problemId === input.problemId)?.attemptId;
    const startedAt = new Date(now.getTime() - input.durationSeconds * 1000);
    let attemptId: string | undefined;
    if (existing) {
      const [updated] = await tx
        .update(attempts)
        .set({ outcome: input.outcome, code: input.code, durationSeconds: input.durationSeconds })
        .where(and(eq(attempts.id, existing), eq(attempts.userId, userId)))
        .returning({ id: attempts.id });
      attemptId = updated?.id;
    }
    if (!attemptId) {
      const [inserted] = await tx
        .insert(attempts)
        .values({
          userId,
          problemId: input.problemId,
          language: mock.language,
          startedAt,
          durationSeconds: input.durationSeconds,
          outcome: input.outcome,
          code: input.code,
          isMock: true,
        })
        .returning({ id: attempts.id });
      attemptId = inserted.id;
    }

    const results = upsertResult(mock.problemIds, mock.results, {
      problemId: input.problemId,
      attemptId,
      outcome: input.outcome,
      durationSeconds: input.durationSeconds,
    });
    await tx.update(mockSessions).set({ results }).where(eq(mockSessions.id, mock.id));
    return { attemptId, results };
  });
}

/**
 * Ends an active mock exactly once: `update … where ended_at is null returning` claims it, then
 * failed attempts are created for unfinished problems. Returns null if it was already finished.
 * Throws MockError if the mock isn't the user's.
 */
export async function claimFinishMock(
  userId: string,
  mockId: string,
  now: Date = new Date(),
): Promise<MockSession | null> {
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(mockSessions)
      .set({ endedAt: now })
      .where(and(eq(mockSessions.id, mockId), eq(mockSessions.userId, userId), isNull(mockSessions.endedAt)))
      .returning();
    if (!claimed) {
      const [exists] = await tx
        .select({ id: mockSessions.id })
        .from(mockSessions)
        .where(and(eq(mockSessions.id, mockId), eq(mockSessions.userId, userId)));
      if (!exists) throw new MockError("Mock not found");
      return null;
    }

    let results = claimed.results;
    const missing = claimed.problemIds.filter((id) => !results.some((r) => r.problemId === id && r.attemptId));
    if (missing.length > 0) {
      const inserted = await tx
        .insert(attempts)
        .values(
          missing.map((problemId) => ({
            userId,
            problemId,
            language: claimed.language,
            startedAt: now,
            durationSeconds: 0,
            outcome: "failed" as const,
            code: "",
            isMock: true,
          })),
        )
        .returning({ id: attempts.id, problemId: attempts.problemId });
      for (const a of inserted) {
        results = upsertResult(claimed.problemIds, results, {
          problemId: a.problemId,
          attemptId: a.id,
          outcome: "failed",
          durationSeconds: 0,
        });
      }
      await tx.update(mockSessions).set({ results }).where(eq(mockSessions.id, claimed.id));
    }
    return { ...claimed, results };
  });
}

/** Sets key_insight + notes on one of the user's attempts. Returns false if not found. */
export async function updateAttemptDebrief(
  userId: string,
  attemptId: string,
  values: { keyInsight: string | null; notes: string },
): Promise<boolean> {
  const rows = await db
    .update(attempts)
    .set(values)
    .where(and(eq(attempts.id, attemptId), eq(attempts.userId, userId), eq(attempts.isMock, true)))
    .returning({ id: attempts.id });
  return rows.length > 0;
}

export async function getPatternName(patternId: string): Promise<string | null> {
  const [row] = await db.select({ name: patterns.name }).from(patterns).where(eq(patterns.id, patternId)).limit(1);
  return row?.name ?? null;
}
