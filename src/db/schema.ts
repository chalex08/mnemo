/**
 * Mnemo database schema (Drizzle ORM, Postgres on Supabase).
 *
 * CONTRACT FILE — owned by Stage 0. Feature sessions must not edit this file;
 * propose changes in /docs/CHANGE_REQUESTS.md instead.
 *
 * Conventions:
 * - Every per-user table has a `user_id` (or similar) column referencing
 *   `profiles.user_id` with ON DELETE CASCADE, so removing a member removes
 *   all of their data. `profiles.user_id` itself references `auth.users.id`.
 * - Shared content (patterns, problems, seeded flashcards, recognition_items)
 *   is global seed data loaded from /content/*.json by `npm run db:seed`.
 * - Timestamps are `timestamptz`.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Supabase auth schema (referenced only; never migrated by drizzle-kit)
// ---------------------------------------------------------------------------
const authSchema = pgSchema("auth");
export const authUsers = authSchema.table("users", {
  id: uuid("id").primaryKey(),
  email: text("email"),
});

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const languageEnum = pgEnum("language", ["cpp", "python", "python2"]);

export const friendshipStatusEnum = pgEnum("friendship_status", [
  "pending",
  "accepted",
  "declined",
]);

export const activityTypeEnum = pgEnum("activity_type", [
  "problem_solved",
  "problem_redo",
  "template_mastered",
  "drill_completed",
  "mock_completed",
  "sprint_completed",
  "streak_milestone",
  "pattern_mastered",
  "challenge_sent",
  "challenge_completed",
  "joined",
]);

/** Fixed set of reactions allowed on feed events. */
export const REACTION_EMOJIS = ["🔥", "👏", "🧠", "💪", "😂"] as const;
export const reactionEmojiEnum = pgEnum("reaction_emoji", REACTION_EMOJIS);

export const challengeStatusEnum = pgEnum("challenge_status", [
  "pending",
  "accepted",
  "completed",
  "declined",
]);

export const difficultyEnum = pgEnum("difficulty", ["easy", "medium", "hard"]);

export const attemptOutcomeEnum = pgEnum("attempt_outcome", [
  "solved_clean",
  "solved_hints",
  "read_solution",
  "failed",
]);

export const mistakeCategoryEnum = pgEnum("mistake_category", [
  "off_by_one",
  "missed_signal",
  "wrong_pattern",
  "brute_force_tle",
  "edge_case",
  "language_syntax",
  "logic_error",
  "other",
]);

export const drillRatingEnum = pgEnum("drill_rating", [
  "perfect",
  "minor_slip",
  "forgot",
]);

export const flashcardDeckEnum = pgEnum("flashcard_deck", [
  "trigger",
  "syntax",
  "complexity",
]);

export const reviewItemTypeEnum = pgEnum("review_item_type", [
  "template",
  "problem",
  "flashcard",
  "recognition",
]);

/** FSRS rating as recorded in review_logs. */
export const reviewRatingEnum = pgEnum("review_rating", [
  "again",
  "hard",
  "good",
  "easy",
]);

export const studySessionKindEnum = pgEnum("study_session_kind", [
  "review",
  "new_problem",
  "drill",
  "sprint",
  "mock",
  "learning",
]);

// Helpers
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------------------------------------------------------------------------
// Membership
// ---------------------------------------------------------------------------
export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url"),
  bio: text("bio"),
  isAdmin: boolean("is_admin").notNull().default(false),
  invitedBy: uuid("invited_by"),
  onboarded: boolean("onboarded").notNull().default(false),
  createdAt: createdAt(),
  lastActiveAt: ts("last_active_at").notNull().defaultNow(),
});

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    token: text("token").notNull().unique(),
    createdBy: uuid("created_by").references(() => profiles.userId, {
      onDelete: "set null",
    }),
    note: text("note"),
    /** If set, only this email (case-insensitive) may redeem the invite. */
    email: text("email"),
    expiresAt: ts("expires_at").notNull(),
    usedBy: uuid("used_by").references(() => profiles.userId, {
      onDelete: "set null",
    }),
    usedAt: ts("used_at"),
    revoked: boolean("revoked").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("invites_created_at_idx").on(t.createdAt)],
);

// ---------------------------------------------------------------------------
// Social
// ---------------------------------------------------------------------------
export const friendships = pgTable(
  "friendships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    addresseeId: uuid("addressee_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    status: friendshipStatusEnum("status").notNull().default("pending"),
    createdAt: createdAt(),
    respondedAt: ts("responded_at"),
  },
  (t) => [
    // Unordered-pair uniqueness: (a,b) and (b,a) collide.
    uniqueIndex("friendships_pair_uq").on(
      sql`least(${t.requesterId}, ${t.addresseeId})`,
      sql`greatest(${t.requesterId}, ${t.addresseeId})`,
    ),
    index("friendships_addressee_idx").on(t.addresseeId),
    check("friendships_not_self", sql`${t.requesterId} <> ${t.addresseeId}`),
  ],
);

export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    type: activityTypeEnum("type").notNull(),
    /** Shape depends on `type` — see ActivityPayloads in src/lib/activity. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index("activity_events_user_created_idx").on(t.userId, t.createdAt),
    // Milestone events are posted at most once (recordActivityOnce ignores the conflict).
    uniqueIndex("activity_events_streak_once_idx")
      .on(t.userId, sql`(${t.payload}->>'days')`)
      .where(sql`${t.type} = 'streak_milestone'`),
    uniqueIndex("activity_events_template_mastered_once_idx")
      .on(t.userId, sql`(${t.payload}->>'patternId')`, sql`(${t.payload}->>'language')`)
      .where(sql`${t.type} = 'template_mastered'`),
    uniqueIndex("activity_events_pattern_mastered_once_idx")
      .on(t.userId, sql`(${t.payload}->>'patternId')`)
      .where(sql`${t.type} = 'pattern_mastered'`),
  ],
);

export const activityReactions = pgTable(
  "activity_reactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => activityEvents.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    emoji: reactionEmojiEnum("emoji").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("activity_reactions_uq").on(t.eventId, t.userId, t.emoji)],
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.userId, { onDelete: "cascade" }),
  preferredLanguage: languageEnum("preferred_language").notNull().default("cpp"),
  weeklyHoursTarget: integer("weekly_hours_target").notNull().default(7),
  newFlashcardsPerDay: integer("new_flashcards_per_day").notNull().default(20),
  problemTimerMinutes: integer("problem_timer_minutes").notNull().default(15),
  shareSolutionsWithFriends: boolean("share_solutions_with_friends")
    .notNull()
    .default(true),
  /** IANA zone for "today", streaks and weekly totals; synced from the browser by the shell. */
  timeZone: text("time_zone").notNull().default("UTC"),
});

// ---------------------------------------------------------------------------
// Shared content (global seed data)
// ---------------------------------------------------------------------------
export const patterns = pgTable(
  "patterns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    orderIndex: integer("order_index").notNull().default(0),
    summary: text("summary").notNull(),
    triggers: jsonb("triggers").$type<string[]>().notNull().default([]),
    templateCpp: text("template_cpp").notNull().default(""),
    templatePython: text("template_python").notNull().default(""),
    templatePython2: text("template_python2").notNull().default(""),
    timeComplexity: text("time_complexity").notNull().default(""),
    spaceComplexity: text("space_complexity").notNull().default(""),
    pitfallsCommon: jsonb("pitfalls_common").$type<string[]>().notNull().default([]),
    pitfallsCpp: jsonb("pitfalls_cpp").$type<string[]>().notNull().default([]),
    pitfallsPython: jsonb("pitfalls_python").$type<string[]>().notNull().default([]),
    pitfallsPython2: jsonb("pitfalls_python2").$type<string[]>().notNull().default([]),
    notesMd: text("notes_md").notNull().default(""),
  },
  (t) => [index("patterns_order_idx").on(t.orderIndex)],
);

export const problems = pgTable("problems", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  difficulty: difficultyEnum("difficulty").notNull(),
  /** e.g. ["blind75", "neetcode150"] */
  lists: jsonb("lists").$type<string[]>().notNull().default([]),
  /** Short ORIGINAL paraphrase — never the LeetCode statement. */
  summary: text("summary").notNull().default(""),
});

export const problemPatterns = pgTable(
  "problem_patterns",
  {
    problemId: uuid("problem_id")
      .notNull()
      .references(() => problems.id, { onDelete: "cascade" }),
    patternId: uuid("pattern_id")
      .notNull()
      .references(() => patterns.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.problemId, t.patternId] }),
    index("problem_patterns_pattern_idx").on(t.patternId),
  ],
);

export const flashcards = pgTable(
  "flashcards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    deck: flashcardDeckEnum("deck").notNull(),
    /** Set for syntax cards; null for language-neutral cards. */
    language: languageEnum("language"),
    front: text("front").notNull(),
    back: text("back").notNull(),
    patternId: uuid("pattern_id").references(() => patterns.id, {
      onDelete: "set null",
    }),
    /** null = seeded/global card. Non-null = private to its creator. */
    createdBy: uuid("created_by").references(() => profiles.userId, {
      onDelete: "cascade",
    }),
  },
  (t) => [
    index("flashcards_deck_idx").on(t.deck, t.language),
    index("flashcards_created_by_idx").on(t.createdBy),
  ],
);

export const recognitionItems = pgTable("recognition_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  summary: text("summary").notNull(),
  answerPatternId: uuid("answer_pattern_id")
    .notNull()
    .references(() => patterns.id, { onDelete: "cascade" }),
  answerDataStructure: text("answer_data_structure").notNull().default(""),
  answerComplexity: text("answer_complexity").notNull().default(""),
  problemId: uuid("problem_id").references(() => problems.id, {
    onDelete: "set null",
  }),
});

// ---------------------------------------------------------------------------
// Per-user practice data
// ---------------------------------------------------------------------------
export const challenges = pgTable(
  "challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    problemId: uuid("problem_id")
      .notNull()
      .references(() => problems.id, { onDelete: "cascade" }),
    /** null = either language is fine. */
    language: languageEnum("language"),
    message: text("message"),
    status: challengeStatusEnum("status").notNull().default("pending"),
    createdAt: createdAt(),
    /** Set when the recipient accepts; only attempts started after this can complete it. */
    acceptedAt: ts("accepted_at"),
    completedAt: ts("completed_at"),
    completedAttemptId: uuid("completed_attempt_id").references(
      () => attempts.id,
      { onDelete: "set null" },
    ),
  },
  (t) => [
    index("challenges_to_idx").on(t.toUserId, t.status),
    index("challenges_from_idx").on(t.fromUserId),
  ],
);

export const attempts = pgTable(
  "attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    problemId: uuid("problem_id")
      .notNull()
      .references(() => problems.id, { onDelete: "cascade" }),
    language: languageEnum("language").notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    outcome: attemptOutcomeEnum("outcome").notNull(),
    code: text("code").notNull().default(""),
    keyInsight: text("key_insight"),
    notes: text("notes"),
    isMock: boolean("is_mock").notNull().default(false),
  },
  (t) => [
    index("attempts_user_started_idx").on(t.userId, t.startedAt),
    index("attempts_user_problem_idx").on(t.userId, t.problemId),
  ],
);

export const mistakes = pgTable(
  "mistakes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    attemptId: uuid("attempt_id").references(() => attempts.id, {
      onDelete: "set null",
    }),
    patternId: uuid("pattern_id").references(() => patterns.id, {
      onDelete: "set null",
    }),
    language: languageEnum("language"),
    category: mistakeCategoryEnum("category").notNull(),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("mistakes_user_created_idx").on(t.userId, t.createdAt)],
);

export const templateDrills = pgTable(
  "template_drills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    patternId: uuid("pattern_id")
      .notNull()
      .references(() => patterns.id, { onDelete: "cascade" }),
    language: languageEnum("language").notNull(),
    code: text("code").notNull().default(""),
    rating: drillRatingEnum("rating").notNull(),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("template_drills_user_pattern_idx").on(t.userId, t.patternId)],
);

/**
 * A user's own template for a pattern in one language. When present it replaces the reference
 * template (patterns.template_*) for that user in every template feature (pattern page, drills).
 */
export const userTemplates = pgTable(
  "user_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    patternId: uuid("pattern_id")
      .notNull()
      .references(() => patterns.id, { onDelete: "cascade" }),
    language: languageEnum("language").notNull(),
    code: text("code").notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("user_templates_uq").on(t.userId, t.patternId, t.language)],
);

export const recognitionAttempts = pgTable(
  "recognition_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => recognitionItems.id, { onDelete: "cascade" }),
    chosenPatternId: uuid("chosen_pattern_id").references(() => patterns.id, {
      onDelete: "set null",
    }),
    chosenComplexity: text("chosen_complexity"),
    correct: boolean("correct").notNull(),
    responseMs: integer("response_ms").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("recognition_attempts_user_idx").on(t.userId, t.createdAt)],
);

export type MockResult = {
  problemId: string;
  attemptId?: string;
  outcome?: "solved_clean" | "solved_hints" | "read_solution" | "failed";
  durationSeconds?: number;
};

export const mockSessions = pgTable(
  "mock_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    language: languageEnum("language").notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    endedAt: ts("ended_at"),
    timeLimitMinutes: integer("time_limit_minutes").notNull(),
    problemIds: jsonb("problem_ids").$type<string[]>().notNull().default([]),
    results: jsonb("results").$type<MockResult[]>().notNull().default([]),
  },
  (t) => [index("mock_sessions_user_idx").on(t.userId, t.startedAt)],
);

// ---------------------------------------------------------------------------
// Spaced repetition (accessed ONLY through src/lib/srs)
// ---------------------------------------------------------------------------
export const reviewItems = pgTable(
  "review_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    itemType: reviewItemTypeEnum("item_type").notNull(),
    /** patterns.id (template), problems.id (problem), flashcards.id, recognition_items.id */
    refId: uuid("ref_id").notNull(),
    /** Required for template/problem; null for flashcard/recognition. */
    language: languageEnum("language"),
    // ts-fsrs Card fields
    due: ts("due").notNull().defaultNow(),
    stability: real("stability").notNull().default(0),
    difficulty: real("difficulty").notNull().default(0),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    learningSteps: integer("learning_steps").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    /** ts-fsrs State: 0 New, 1 Learning, 2 Review, 3 Relearning */
    state: smallint("state").notNull().default(0),
    lastReview: ts("last_review"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("review_items_uq")
      .on(t.userId, t.itemType, t.refId, t.language)
      .nullsNotDistinct(),
    index("review_items_user_due_idx").on(t.userId, t.due),
    check(
      "review_items_language_required",
      sql`(${t.itemType} in ('template','problem')) = (${t.language} is not null)`,
    ),
  ],
);

export const reviewLogs = pgTable(
  "review_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    reviewItemId: uuid("review_item_id")
      .notNull()
      .references(() => reviewItems.id, { onDelete: "cascade" }),
    rating: reviewRatingEnum("rating").notNull(),
    reviewedAt: ts("reviewed_at").notNull().defaultNow(),
    durationMs: integer("duration_ms").notNull().default(0),
  },
  (t) => [index("review_logs_user_reviewed_idx").on(t.userId, t.reviewedAt)],
);

export const studySessions = pgTable(
  "study_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    startedAt: ts("started_at").notNull().defaultNow(),
    endedAt: ts("ended_at"),
    minutes: integer("minutes").notNull().default(0),
    kind: studySessionKindEnum("kind").notNull(),
  },
  (t) => [index("study_sessions_user_started_idx").on(t.userId, t.startedAt)],
);
