/**
 * Shared UI building blocks for all Mnemo features.
 * Import from "@/components/shared" (server or client components).
 * Client-only pieces carry their own "use client" directive.
 */
export { CodeDiff, type CodeDiffProps } from "./code-diff";
export {
  CodeEditor,
  CodeEditorSkeleton,
  defaultEditorOptions,
  type CodeEditorProps,
  type MonacoOptions,
} from "./code-editor";
export { DifficultyBadge, type DifficultyBadgeProps } from "./difficulty-badge";
export { EmptyState, type EmptyStateProps } from "./empty-state";
export { formatDuration } from "./format-duration";
export { LanguageBadge, type LanguageBadgeProps } from "./language-badge";
export { LanguageSwitcher, type LanguageSwitcherProps } from "./language-switcher";
export { PageHeader, type PageHeaderProps } from "./page-header";
export { PatternBadge, type PatternBadgeProps } from "./pattern-badge";
export {
  DRILL_RATING_OPTIONS,
  FSRS_RATING_OPTIONS,
  RatingButtons,
  type RatingButtonsProps,
} from "./rating-buttons";
export { Timer, type TimerProps } from "./timer";
export { useMediaQuery } from "./use-media-query";
export { useTimer, type TimerMode, type TimerState, type UseTimerOptions } from "./use-timer";
export {
  UserAvatar,
  getInitials,
  hueFromString,
  type UserAvatarProps,
  type UserAvatarSize,
} from "./user-avatar";
export { UserLink, type UserLinkProps } from "./user-link";
