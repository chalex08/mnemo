/**
 * Shared row and enum types inferred from the Drizzle schema.
 * Type-only module: safe to import from server and client code.
 *
 *   import type { Profile, ReviewItemType, Language } from "@/types";
 */
import type {
  activityEvents,
  activityReactions,
  activityTypeEnum,
  attemptOutcomeEnum,
  attempts,
  challengeStatusEnum,
  challenges,
  difficultyEnum,
  drillRatingEnum,
  flashcardDeckEnum,
  flashcards,
  friendshipStatusEnum,
  friendships,
  invites,
  mistakeCategoryEnum,
  mistakes,
  mockSessions,
  patterns,
  problemPatterns,
  problems,
  profiles,
  REACTION_EMOJIS,
  recognitionAttempts,
  recognitionItems,
  reviewItemTypeEnum,
  reviewItems,
  reviewLogs,
  reviewRatingEnum,
  studySessionKindEnum,
  studySessions,
  templateDrills,
  userTemplates,
  userSettings,
} from "@/db/schema";

export type { Language, LanguageInfo } from "@/lib/language";
export type { MockResult } from "@/db/schema";

// --- Row types (select) ----------------------------------------------------
export type Profile = typeof profiles.$inferSelect;
export type Invite = typeof invites.$inferSelect;
export type Friendship = typeof friendships.$inferSelect;
export type ActivityEvent = typeof activityEvents.$inferSelect;
export type ActivityReaction = typeof activityReactions.$inferSelect;
export type Challenge = typeof challenges.$inferSelect;
export type UserSettings = typeof userSettings.$inferSelect;
export type Pattern = typeof patterns.$inferSelect;
export type Problem = typeof problems.$inferSelect;
export type ProblemPattern = typeof problemPatterns.$inferSelect;
export type Flashcard = typeof flashcards.$inferSelect;
export type RecognitionItem = typeof recognitionItems.$inferSelect;
export type Attempt = typeof attempts.$inferSelect;
export type Mistake = typeof mistakes.$inferSelect;
export type TemplateDrill = typeof templateDrills.$inferSelect;
export type UserTemplate = typeof userTemplates.$inferSelect;
export type RecognitionAttempt = typeof recognitionAttempts.$inferSelect;
export type MockSession = typeof mockSessions.$inferSelect;
export type ReviewItem = typeof reviewItems.$inferSelect;
export type ReviewLog = typeof reviewLogs.$inferSelect;
export type StudySession = typeof studySessions.$inferSelect;

// --- Insert types ------------------------------------------------------------
export type NewProfile = typeof profiles.$inferInsert;
export type NewInvite = typeof invites.$inferInsert;
export type NewFriendship = typeof friendships.$inferInsert;
export type NewActivityEvent = typeof activityEvents.$inferInsert;
export type NewActivityReaction = typeof activityReactions.$inferInsert;
export type NewChallenge = typeof challenges.$inferInsert;
export type NewUserSettings = typeof userSettings.$inferInsert;
export type NewPattern = typeof patterns.$inferInsert;
export type NewProblem = typeof problems.$inferInsert;
export type NewProblemPattern = typeof problemPatterns.$inferInsert;
export type NewFlashcard = typeof flashcards.$inferInsert;
export type NewRecognitionItem = typeof recognitionItems.$inferInsert;
export type NewAttempt = typeof attempts.$inferInsert;
export type NewMistake = typeof mistakes.$inferInsert;
export type NewTemplateDrill = typeof templateDrills.$inferInsert;
export type NewRecognitionAttempt = typeof recognitionAttempts.$inferInsert;
export type NewMockSession = typeof mockSessions.$inferInsert;
export type NewReviewItem = typeof reviewItems.$inferInsert;
export type NewReviewLog = typeof reviewLogs.$inferInsert;
export type NewStudySession = typeof studySessions.$inferInsert;

// --- Enum value unions -------------------------------------------------------
export type AttemptOutcome = (typeof attemptOutcomeEnum.enumValues)[number];
export type DrillRating = (typeof drillRatingEnum.enumValues)[number];
export type FlashcardDeck = (typeof flashcardDeckEnum.enumValues)[number];
export type ReviewItemType = (typeof reviewItemTypeEnum.enumValues)[number];
export type ReviewRating = (typeof reviewRatingEnum.enumValues)[number];
export type StudySessionKind = (typeof studySessionKindEnum.enumValues)[number];
export type MistakeCategory = (typeof mistakeCategoryEnum.enumValues)[number];
export type Difficulty = (typeof difficultyEnum.enumValues)[number];
export type ActivityType = (typeof activityTypeEnum.enumValues)[number];
export type FriendshipStatus = (typeof friendshipStatusEnum.enumValues)[number];
export type ChallengeStatus = (typeof challengeStatusEnum.enumValues)[number];
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];
