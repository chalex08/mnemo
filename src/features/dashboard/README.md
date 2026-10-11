# Dashboard (feature 9)

Data layer for `/dashboard`. Shapes live in `types.ts`.

| File | Kind | Exports |
|---|---|---|
| `mastery-core.ts` | pure, client-safe | formula constants, `templateComponent`, `problemComponent`, `recognitionComponent`, `masteryScore`, `masteryLevel`, `buildMastery`, `weakestPatterns` |
| `mastery.ts` | server-only | `computeMasteryByView(userId)`, `computeMastery(userId, language?)` |
| `stats-core.ts` | pure, client-safe | `computeStreak`, `localDateString`, `addDays`, `mondayOf`, `startOfLocalDate`, `safeTimeZone`, `fillWeeks`, `fillForecast`, `milestonesToPost`, `STREAK_MILESTONES` |
| `queries.ts` | server-only | `getStudyTime`, `getStreak`, `getReviewForecast`, `getLanguageStats` |
| `milestones.ts` | server-only | `postStreakMilestone(userId, currentStreak)` |
| `mistake-stats.ts` | server-only | `getMistakeStats(userId, opts?)` (temporary, see TODO in the file) |
| `srs-read.ts` | server-only | read-only `review_items` / `review_logs` adapter (pending a change request) |

`computeMastery*` do **not** check permissions. Before showing another member's data, check
`canViewUserData(viewer, owner)`.

## Mastery formula

For each pattern p and language L there are three components in [0, 1].

**Template T(p, L)**, from the user's template review item for (p, L):

- no item, or state 0 (new, never reviewed): 0
- otherwise `min(1, stability / 21)`, where stability is the FSRS stability in days (21 days means solidly memorised)
- if the state is 3 (relearning), the value is multiplied by 0.5

**Problems P(p, L)**: over the problems linked to p (`problem_patterns`), take the latest attempt in L
per problem (mock attempts included) and score its outcome: `solved_clean` 1, `solved_hints` 0.6,
`read_solution` 0.2, `failed` 0. With `target = min(3, number of problems linked to p)`,
`P = min(1, sum(scores) / target)`, and `P = 0` when `target = 0`.

**Recognition R(p)** (the same in every language): over the user's last 20 recognition attempts on
items whose answer pattern is p, `R = correct / max(attempts, 5)`. At least 5 correct answers are
needed for full credit.

**Score**

```
Score(p, L)        = round(100 * (0.4 T(p,L) + 0.4 P(p,L) + 0.2 R(p)))
Score(p, combined) = round(100 * (0.4 avg(T_cpp, T_py) + 0.4 avg(P_cpp, P_py) + 0.2 R(p)))
```

In the combined view, the reported components are those averages.

**Level** (heatmap bucket): 0 when the score is 0, 1 for 1–24, 2 for 25–49, 3 for 50–79, 4 for 80 and up.
`mastered` means `score >= 80` (`MASTERED_THRESHOLD`). `started` is true when the view has any template
item with state != 0, any attempt, or any recognition attempt. Recognition counts for every view.

## Other definitions

- **Active day** (streak): a local calendar day in the user's time zone with any `review_logs`,
  `attempts`, `template_drills` or `recognition_attempts` row, or a `study_sessions` row with minutes > 0.
  The current streak ends today, or yesterday if today has no activity yet.
- **Streak milestones**: 7, 30 and 100 days. Each one is posted at most once per user. Only the highest
  milestone reached is posted, and a lower one is never posted after a higher one.
- **Templates mastered** (language stats): template items in state 2 (review) with stability >= 21,
  which is the point where T reaches 1.
- **Forecast**: visible review items (same language and visibility rule as `@/lib/srs`), counted per
  local due date over 14 days. Overdue items are counted on today.
