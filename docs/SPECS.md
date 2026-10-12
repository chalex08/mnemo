Prompt: Session A (Content)

You are one of 6 Claude Code sessions building features of "Mnemo" IN PARALLEL, each in its own git worktree and branch. Mnemo is a LeetCode learning app used by a small invite-only group of friends. Read /docs/CONTRACTS.md and README.md fully before writing any code — they define the schema, auth helpers, SRS API, study-sessions API, activity API, social helpers, shared components, routes, and file ownership.

Rules:
- Only edit files you own (listed below). Never edit src/db/schema.ts, src/lib/*, src/components/shared, auth, or the nav. If you truly need a contract change, append it to /docs/CHANGE_REQUESTS.md with a justification and work around it with a local adapter in your feature folder.
- Every server action and loader starts with getCurrentUser(); all of a user's own data is scoped by their user_id. If you ever show another member's data, check canViewUserData first.
- All spaced-repetition scheduling goes through src/lib/srs. All study time goes through src/lib/sessions. Post notable events to the friends feed via recordActivity using the documented payload shapes.
- Use server actions for mutations, server components for data loading where sensible, and shadcn/ui for UI. Must work well on mobile.
- LANGUAGES: every code-related feature must fully support C++, Python 3 and Python 2 (separate languages). Default to the global language, allow a per-item switch with LanguageSwitcher, use the shared CodeEditor/CodeDiff, and always pass language to ensureReviewItem/recordReview for template and problem items. Show a LanguageBadge wherever code or history is displayed.
- FREE TIER: no paid services, no external APIs needing keys, no heavy server work. Keep queries efficient (select only needed columns, paginate lists).
- Keep it simple: this is a small trusted group, so don't build elaborate permission systems, rate limiting, or privacy settings beyond what's specified.
- Use subagents in parallel for independent sub-parts of your feature set, then integrate and review their work yourself.
- Write unit tests for logic and at least one Playwright e2e test per page you own (use npm run db:seed:demo for multi-user scenarios).
- Done means: build, typecheck, lint, and tests all pass on your branch; commit with clear messages and push your branch. Do not merge into main.
- Finish with a summary: what you built, files changed, anything in CHANGE_REQUESTS.md, exported functions other sessions might use, and known gaps.

YOUR SCOPE: all seed content in /content/*.json. You own /content/ and nothing else. Do not touch app code. Use parallel subagents, one per content file, then cross-check consistency (every slug referenced must exist).

1. patterns.json — ~22 patterns in a sensible learning order: arrays & hashing, two pointers, sliding window (fixed + variable), stack, monotonic stack, binary search (on array + on answer), linked list (fast/slow, reversal), trees DFS, trees BFS, BST, tries, heap / top-k, intervals, greedy, backtracking, graphs BFS/DFS on grids, union-find, topological sort, Dijkstra, 1D DP, 2D/grid DP, knapsack/subsequence DP, prefix sums & difference arrays, bit manipulation.
   For each: name, slug, category, summary (2–3 sentences), 4–8 trigger signals phrased as things you'd notice in a problem statement (e.g. "array is sorted and you need a pair", "range increments applied many times"), TWO canonical templates — idiomatic, compilable modern C++20 and idiomatic Python 3 (using the standard library the way strong Python interview solutions do: collections.deque/defaultdict/Counter, heapq, bisect, functools.cache, etc.) — each generic, minimal, and commented with the WHY, structurally parallel so they're easy to compare. Also time and space complexity, 3–6 common pitfalls shared by both languages, plus language-specific pitfalls (e.g. C++: int overflow, size_t comparisons, iterator invalidation; Python: mutable default arguments, recursion limit, heapq being min-only, [[0]*n]*m aliasing), and short notes_md.
2. problems.json — the NeetCode 150 list (which includes Blind 75; tag each with its lists). For each: slug, title, LeetCode URL, difficulty, pattern slugs, and a 1–2 sentence summary written ENTIRELY IN YOUR OWN WORDS. Never copy LeetCode problem statements, examples, or constraints.
3. flashcards.json — ~220 cards across three decks: trigger -> pattern (language null), complexity facts (language null), and syntax & gotchas split by language — ~70 C++ cards (vector, unordered_map/set, map/set ordering, priority_queue and custom comparators, stack/queue/deque, sort with lambdas, lower_bound/upper_bound, string ops, pair/tuple/structured bindings, size_t vs int, INT_MAX overflow, etc.) and ~70 Python cards (list/dict/set idioms, deque/defaultdict/Counter, heapq including max-heap via negation and tuples, bisect, sorted with key, slicing and copying, join for string building, recursion limits and functools.cache, float('inf'), floor division with negatives, enumerate/zip, etc.). Include paired cards asking the same operation in both languages (give them a shared pair_key field in the JSON).
4. recognition.json — ~200 recognition items: an ORIGINAL short scenario (1–3 sentences, not a copy of any LeetCode statement) plus the correct pattern slug, data structure, and target complexity. Include deliberate "near-miss" pairs that read similarly but need different patterns. Spread evenly across all patterns.

Validate: write /content/validate.ts that checks JSON shape against the seed format in CONTRACTS.md and that all referenced slugs exist, and run it. Compile-check every C++ template with g++ -std=c++20 -fsyntax-only (wrap in a minimal harness as needed) and every Python template with python3 -m py_compile. For at least the core patterns, write a tiny smoke test per template in both languages and run it to confirm both versions behave identically. If pair_key needs a schema column, add a CHANGE_REQUESTS.md entry; the seeder can ignore unknown fields meanwhile.

Use PORT=3000 for any dev server or e2e tests you run, and sign in with the loginAs helper described in the Testing section of CONTRACTS.md.
Other sessions are running tests against the same database at the same time. Demo and test data is already seeded, so do not run db:seed:demo, db:unseed:demo, or any migrations. Tests must create any extra data they need with unique identifiers and clean it up afterwards, and must never delete or modify the demo/test users' profiles or their friendship with each other.


Prompt: Session B (Pattern library + template drills)

You are one of 6 Claude Code sessions building features of "Mnemo" IN PARALLEL, each in its own git worktree and branch. Mnemo is a LeetCode learning app used by a small invite-only group of friends. Read /docs/CONTRACTS.md and README.md fully before writing any code — they define the schema, auth helpers, SRS API, study-sessions API, activity API, social helpers, shared components, routes, and file ownership.

Rules:
- Only edit files you own (listed below). Never edit src/db/schema.ts, src/lib/*, src/components/shared, auth, or the nav. If you truly need a contract change, append it to /docs/CHANGE_REQUESTS.md with a justification and work around it with a local adapter in your feature folder.
- Every server action and loader starts with getCurrentUser(); all of a user's own data is scoped by their user_id. If you ever show another member's data, check canViewUserData first.
- All spaced-repetition scheduling goes through src/lib/srs. All study time goes through src/lib/sessions. Post notable events to the friends feed via recordActivity using the documented payload shapes.
- Use server actions for mutations, server components for data loading where sensible, and shadcn/ui for UI. Must work well on mobile.
- LANGUAGES: every code-related feature must fully support C++, Python 3 and Python 2 (separate languages). Default to the global language, allow a per-item switch with LanguageSwitcher, use the shared CodeEditor/CodeDiff, and always pass language to ensureReviewItem/recordReview for template and problem items. Show a LanguageBadge wherever code or history is displayed.
- FREE TIER: no paid services, no external APIs needing keys, no heavy server work. Keep queries efficient (select only needed columns, paginate lists).
- Keep it simple: this is a small trusted group, so don't build elaborate permission systems, rate limiting, or privacy settings beyond what's specified.
- Use subagents in parallel for independent sub-parts of your feature set, then integrate and review their work yourself.
- Write unit tests for logic and at least one Playwright e2e test per page you own (use npm run db:seed:demo for multi-user scenarios).
- Done means: build, typecheck, lint, and tests all pass on your branch; commit with clear messages and push your branch. Do not merge into main.
- Finish with a summary: what you built, files changed, anything in CHANGE_REQUESTS.md, exported functions other sessions might use, and known gaps.

YOUR SCOPE: features 1 and 2. You own /src/app/patterns/**, /src/app/drills/**, /src/features/patterns/**, /src/features/drills/**.

Feature 1 — Pattern library:
- /patterns: grid/list of all patterns in learning order, filterable by category, each showing name, summary, mastery indicator per language (from template review_items), and problem count.
- /patterns/[slug]: summary, trigger signals, the template in a read-only CodeEditor with copy button and C++/Python tabs (defaulting to the global language), a "side by side" view of both, complexity, common pitfalls plus the selected language's pitfalls, notes (markdown), and linked problems (with the user's latest outcome per problem and language, linking to /problems/[slug]). Buttons: "Drill this template" and "Add to review queue" (ensureReviewItem 'template' for the selected language). Also a small "Friends who've mastered this" row of UserAvatars (template review items in a mature state, via getFriendIds).

Feature 2 — Template drills:
- /drills: pick a pattern and language (or "drill what's due" which pulls due template review items for the current language, with an option for both), then a blank CodeEditor with a stopwatch. Support ?pattern=<slug>&language=<cpp|python>&from=today.
- On submit: side-by-side CodeDiff of the user's code vs the canonical template for that language, plus a normalised similarity score (ignore whitespace and comments — // and /* */ for C++, # and docstrings for Python; never ignore Python indentation structure) as a hint.
- "Translate drill" mode: show the template in one language and write it in the other, then diff against the canonical version. Counts as a drill for the target language.
- Self-rate perfect / minor slip / forgot. Save template_drills, recordReview via the mapping helper, log a study session (kind 'drill'). Post drill_completed activity only for perfect ratings, and template_mastered when the FSRS card first reaches a mature state (document your threshold).
- Option to hide template comments in the reference to focus on structure.
- Drill history per pattern on the pattern page (date, language, rating, time), filterable by language.

Use PORT=3001 for any dev server or e2e tests you run, and sign in with the loginAs helper described in the Testing section of CONTRACTS.md.
Other sessions are running tests against the same database at the same time. Demo and test data is already seeded, so do not run db:seed:demo, db:unseed:demo, or any migrations. Tests must create any extra data they need with unique identifiers and clean it up afterwards, and must never delete or modify the demo/test users' profiles or their friendship with each other.


Prompt: Session C (Problem tracker + mistake log)

You are one of 6 Claude Code sessions building features of "Mnemo" IN PARALLEL, each in its own git worktree and branch. Mnemo is a LeetCode learning app used by a small invite-only group of friends. Read /docs/CONTRACTS.md and README.md fully before writing any code — they define the schema, auth helpers, SRS API, study-sessions API, activity API, social helpers, shared components, routes, and file ownership.

Rules:
- Only edit files you own (listed below). Never edit src/db/schema.ts, src/lib/*, src/components/shared, auth, or the nav. If you truly need a contract change, append it to /docs/CHANGE_REQUESTS.md with a justification and work around it with a local adapter in your feature folder.
- Every server action and loader starts with getCurrentUser(); all of a user's own data is scoped by their user_id. If you ever show another member's data, check canViewUserData first.
- All spaced-repetition scheduling goes through src/lib/srs. All study time goes through src/lib/sessions. Post notable events to the friends feed via recordActivity using the documented payload shapes.
- Use server actions for mutations, server components for data loading where sensible, and shadcn/ui for UI. Must work well on mobile.
- LANGUAGES: every code-related feature must fully support C++, Python 3 and Python 2 (separate languages). Default to the global language, allow a per-item switch with LanguageSwitcher, use the shared CodeEditor/CodeDiff, and always pass language to ensureReviewItem/recordReview for template and problem items. Show a LanguageBadge wherever code or history is displayed.
- FREE TIER: no paid services, no external APIs needing keys, no heavy server work. Keep queries efficient (select only needed columns, paginate lists).
- Keep it simple: this is a small trusted group, so don't build elaborate permission systems, rate limiting, or privacy settings beyond what's specified.
- Use subagents in parallel for independent sub-parts of your feature set, then integrate and review their work yourself.
- Write unit tests for logic and at least one Playwright e2e test per page you own (use npm run db:seed:demo for multi-user scenarios).
- Done means: build, typecheck, lint, and tests all pass on your branch; commit with clear messages and push your branch. Do not merge into main.
- Finish with a summary: what you built, files changed, anything in CHANGE_REQUESTS.md, exported functions other sessions might use, and known gaps.

YOUR SCOPE: features 3 and 10. You own /src/app/problems/**, /src/app/mistakes/**, /src/features/problems/**, /src/features/mistakes/**.

Feature 3 — Problem tracker with read-then-recall:
- /problems: table of all problems with filters (list, pattern, difficulty, language, status: unattempted / due / mastered / struggling), search, and sort. Status per language from attempts + review_items.
- /problems/[slug]: title, link to LeetCode (new tab), summary, pattern badges (hideable via a "hide patterns" toggle for recognition practice), my attempt history, and a "Start attempt" flow:
  1. Countdown using problem_timer_minutes from settings (default 15); on expiry prompt: "Time's up — read the solution on LeetCode, then come back."
  2. Outcome picker: solved clean / solved with hints / read solution / failed.
  3. Final code in the CodeEditor for the attempt's language, a one-line key insight (required), optional notes.
  4. If read_solution or failed, a "Recall now" step: the editor clears and I must rewrite the solution from memory before saving.
  5. Optional inline "log a mistake".
  Save attempt, ensureReviewItem('problem', language) + recordReview, log a study session ('new_problem' or 'review' if it was a due redo). Post problem_solved (first clean or hinted solve in that language) or problem_redo activity.
- Every attempt records its language (default global, switchable). Redos are scheduled per language. If solved in one language, offer "Solve in the other language", and after submission show my earlier solution side by side.
- Past key insights shown prominently on redo attempts, but only after the attempt is submitted.
- "Friends' solutions" panel: AFTER I've submitted an attempt for this problem, list accepted friends who have solved it (respecting their share_solutions_with_friends setting), with language, outcome, time, and key insight; click to view their code read-only. Hidden before I've attempted it so it can't be used to peek.
- Export getFriendSolutions(viewerId, problemId) from /src/features/problems/friends.ts.

Feature 10 — Mistake log:
- Mistakes logged from an attempt inherit its language; language_syntax displays as "C++ syntax" or "Python syntax".
- /mistakes: my mistakes with filters by category, pattern, and language; charts of counts by category and by pattern over time (recharts) with a language split; highlight my top 3 failure modes in the last 30 days. Mistakes are private to each user.
- Export getMistakeStats(userId) from /src/features/mistakes/stats.ts for the dashboard session.

Use PORT=3002 for any dev server or e2e tests you run, and sign in with the loginAs helper described in the Testing section of CONTRACTS.md.
Other sessions are running tests against the same database at the same time. Demo and test data is already seeded, so do not run db:seed:demo, db:unseed:demo, or any migrations. Tests must create any extra data they need with unique identifiers and clean it up afterwards, and must never delete or modify the demo/test users' profiles or their friendship with each other.


Prompt: Session D (Review queue, session builder, dashboard)

You are one of 6 Claude Code sessions building features of "Mnemo" IN PARALLEL, each in its own git worktree and branch. Mnemo is a LeetCode learning app used by a small invite-only group of friends. Read /docs/CONTRACTS.md and README.md fully before writing any code — they define the schema, auth helpers, SRS API, study-sessions API, activity API, social helpers, shared components, routes, and file ownership.

Rules:
- Only edit files you own (listed below). Never edit src/db/schema.ts, src/lib/*, src/components/shared, auth, or the nav. If you truly need a contract change, append it to /docs/CHANGE_REQUESTS.md with a justification and work around it with a local adapter in your feature folder.
- Every server action and loader starts with getCurrentUser(); all of a user's own data is scoped by their user_id. If you ever show another member's data, check canViewUserData first.
- All spaced-repetition scheduling goes through src/lib/srs. All study time goes through src/lib/sessions. Post notable events to the friends feed via recordActivity using the documented payload shapes.
- Use server actions for mutations, server components for data loading where sensible, and shadcn/ui for UI. Must work well on mobile.
- LANGUAGES: every code-related feature must fully support C++, Python 3 and Python 2 (separate languages). Default to the global language, allow a per-item switch with LanguageSwitcher, use the shared CodeEditor/CodeDiff, and always pass language to ensureReviewItem/recordReview for template and problem items. Show a LanguageBadge wherever code or history is displayed.
- FREE TIER: no paid services, no external APIs needing keys, no heavy server work. Keep queries efficient (select only needed columns, paginate lists).
- Keep it simple: this is a small trusted group, so don't build elaborate permission systems, rate limiting, or privacy settings beyond what's specified.
- Use subagents in parallel for independent sub-parts of your feature set, then integrate and review their work yourself.
- Write unit tests for logic and at least one Playwright e2e test per page you own (use npm run db:seed:demo for multi-user scenarios).
- Done means: build, typecheck, lint, and tests all pass on your branch; commit with clear messages and push your branch. Do not merge into main.
- Finish with a summary: what you built, files changed, anything in CHANGE_REQUESTS.md, exported functions other sessions might use, and known gaps.

YOUR SCOPE: features 7, 8, and 9. You own /src/app/today/**, /src/app/dashboard/**, /src/features/review/**, /src/features/dashboard/**. Other sessions build the item-specific pages in parallel; render review items generically and link into their routes.

Feature 7 — Unified review queue (/today):
- Everything due today from getDueItems, grouped by type with counts, plus overdue count. Filter by the global language by default with a "both languages" option; LanguageBadge on template and problem items.
- Inline review for quick types: flashcards (front, reveal back, RatingButtons) and recognition items (summary, choose pattern from a searchable list, reveal answer; auto-rate correct=good, wrong=again, slow-but-correct=hard).
- Templates and problems link to /drills?pattern=<slug>&language=<lang>&from=today and /problems/<slug>?language=<lang>&from=today. Mark them done once a review log exists for today.
- Keyboard shortcuts on desktop (space to reveal, 1–4 to rate). Session progress bar.
- Small "pending challenges" callout linking to /challenges if any are waiting (query the challenges table directly, read-only).

Feature 8 — Session builder:
- On /today, "Build a session": enter available minutes (presets 20 / 45 / 90) and language (cpp, python, or both). Generate an ordered plan: due reviews first (estimates: flashcard 20s, recognition 30s, template 3min, problem redo 15min), then any accepted challenge from a friend, then one new problem from the next unmastered pattern in learning order (with both languages, pick whichever language is further behind for that pattern), then a recognition sprint if time remains. Show as a checklist with links and track completion.
- Pure planning function in /src/features/review/planner.ts with thorough unit tests.

Feature 9 — Personal mastery dashboard (/dashboard):
- Pattern mastery heatmap combining template review state, problem outcomes, and recognition accuracy (define and document the formula), with C++ / Python / combined views. Export computeMastery(userId, language?) from /src/features/dashboard/mastery.ts so the social session's profile pages can reuse it.
- Weakest 5 patterns with "practise" links.
- Hours this week vs weekly_hours_target, weekly hours for the last 12 weeks, streak counter. Post a streak_milestone activity at 7, 30, and 100 days (once each).
- Review forecast: items due per day for the next 14 days.
- Language comparison panel: problems solved, templates mastered, average solve time per language.
- Mistake panel: import getMistakeStats from /src/features/mistakes/stats.ts if it exists; otherwise a local stub matching the documented signature, clearly marked TODO for Stage 2.

Use PORT=3003 for any dev server or e2e tests you run, and sign in with the loginAs helper described in the Testing section of CONTRACTS.md.
Other sessions are running tests against the same database at the same time. Demo and test data is already seeded, so do not run db:seed:demo, db:unseed:demo, or any migrations. Tests must create any extra data they need with unique identifiers and clean it up afterwards, and must never delete or modify the demo/test users' profiles or their friendship with each other.


Prompt: Session E (recognition sprints, flashcards, mock assessments)

You are one of 6 Claude Code sessions building features of "Mnemo" IN PARALLEL, each in its own git worktree and branch. Mnemo is a LeetCode learning app used by a small invite-only group of friends. Read /docs/CONTRACTS.md and README.md fully before writing any code — they define the schema, auth helpers, SRS API, study-sessions API, activity API, social helpers, shared components, routes, and file ownership.

Rules:
- Only edit files you own (listed below). Never edit src/db/schema.ts, src/lib/*, src/components/shared, auth, or the nav. If you truly need a contract change, append it to /docs/CHANGE_REQUESTS.md with a justification and work around it with a local adapter in your feature folder.
- Every server action and loader starts with getCurrentUser(); all of a user's own data is scoped by their user_id. If you ever show another member's data, check canViewUserData first.
- All spaced-repetition scheduling goes through src/lib/srs. All study time goes through src/lib/sessions. Post notable events to the friends feed via recordActivity using the documented payload shapes.
- Use server actions for mutations, server components for data loading where sensible, and shadcn/ui for UI. Must work well on mobile.
- LANGUAGES: every code-related feature must fully support C++, Python 3 and Python 2 (separate languages). Default to the global language, allow a per-item switch with LanguageSwitcher, use the shared CodeEditor/CodeDiff, and always pass language to ensureReviewItem/recordReview for template and problem items. Show a LanguageBadge wherever code or history is displayed.
- FREE TIER: no paid services, no external APIs needing keys, no heavy server work. Keep queries efficient (select only needed columns, paginate lists).
- Keep it simple: this is a small trusted group, so don't build elaborate permission systems, rate limiting, or privacy settings beyond what's specified.
- Use subagents in parallel for independent sub-parts of your feature set, then integrate and review their work yourself.
- Write unit tests for logic and at least one Playwright e2e test per page you own (use npm run db:seed:demo for multi-user scenarios).
- Done means: build, typecheck, lint, and tests all pass on your branch; commit with clear messages and push your branch. Do not merge into main.
- Finish with a summary: what you built, files changed, anything in CHANGE_REQUESTS.md, exported functions other sessions might use, and known gaps.

YOUR SCOPE: features 4, 5, and 6. You own /src/app/sprints/**, /src/app/flashcards/**, /src/app/mock/**, /src/features/sprints/**, /src/features/flashcards/**, /src/features/mock/**.

Feature 4 — Recognition sprints (/sprints) — language-neutral:
- Choose length (10 / 20 / 30), scope (all patterns, specific patterns, or "my weakest"), and time per item (default 45s).
- Each item: scenario, pick pattern (searchable), pick target complexity from a fixed list (O(1), O(log n), O(n), O(n log n), O(n²), O(2^n), O(n·m)), countdown. Answer revealed immediately with the correct data structure.
- Save recognition_attempts, ensureReviewItem('recognition') + recordReview, log study session ('sprint'), post sprint_completed with score.
- Results: score, average response time, per-pattern breakdown, and a CONFUSION MAP across my sprint history highlighting my most common confusions. Export getConfusionPairs(userId) and getSprintStats(userId) from /src/features/sprints/stats.ts.
- "Best sprint scores among friends" panel on the sprint start page (via getFriendIds).

Feature 5 — Flashcards (/flashcards):
- Decks: trigger / C++ syntax / Python syntax / complexity, with counts and due counts. Syntax decks follow the global language by default, both available. A "compare" view shows paired C++ and Python cards side by side.
- Study mode: due cards first, then new cards (new_flashcards_per_day from settings). Flip animation, RatingButtons, keyboard shortcuts, recordReview each time.
- Card browser with search and language filter; add my own custom cards (created_by = me; private to me).

Feature 6 — Mock assessments (/mock):
- Configure: language (default global), number of problems (2 or 3), difficulty mix, total time (default 75 min), source (unattempted in this language only / mix). Pattern labels hidden throughout.
- During: overall countdown, per-problem LeetCode links and stopwatches, per-problem "done" with outcome and code paste in the mock's language. Warn before navigating to pattern pages during an active mock.
- After: debrief revealing each problem's patterns, time, outcome, plus prompts for which pattern I thought it was and a key insight. Save mock_sessions and an attempts row per problem (is_mock = true, with language), recordReview each, log study session ('mock'), post mock_completed with score and total time.
- Mock history with scores over time.

Use PORT=3004 for any dev server or e2e tests you run, and sign in with the loginAs helper described in the Testing section of CONTRACTS.md.
Other sessions are running tests against the same database at the same time. Demo and test data is already seeded, so do not run db:seed:demo, db:unseed:demo, or any migrations. Tests must create any extra data they need with unique identifiers and clean it up afterwards, and must never delete or modify the demo/test users' profiles or their friendship with each other.


Prompt: Session F (Profiles, friends, feed, leaderboard, challenges)

You are one of 6 Claude Code sessions building features of "Mnemo" IN PARALLEL, each in its own git worktree and branch. Mnemo is a LeetCode learning app used by a small invite-only group of friends. Read /docs/CONTRACTS.md and README.md fully before writing any code — they define the schema, auth helpers, SRS API, study-sessions API, activity API, social helpers, shared components, routes, and file ownership.

Rules:
- Only edit files you own (listed below). Never edit src/db/schema.ts, src/lib/*, src/components/shared, auth, or the nav. If you truly need a contract change, append it to /docs/CHANGE_REQUESTS.md with a justification and work around it with a local adapter in your feature folder.
- Every server action and loader starts with getCurrentUser(); all of a user's own data is scoped by their user_id. If you ever show another member's data, check canViewUserData first.
- All spaced-repetition scheduling goes through src/lib/srs. All study time goes through src/lib/sessions. Post notable events to the friends feed via recordActivity using the documented payload shapes.
- Use server actions for mutations, server components for data loading where sensible, and shadcn/ui for UI. Must work well on mobile.
- LANGUAGES: every code-related feature must fully support C++, Python 3 and Python 2 (separate languages). Default to the global language, allow a per-item switch with LanguageSwitcher, use the shared CodeEditor/CodeDiff, and always pass language to ensureReviewItem/recordReview for template and problem items. Show a LanguageBadge wherever code or history is displayed.
- FREE TIER: no paid services, no external APIs needing keys, no heavy server work. Keep queries efficient (select only needed columns, paginate lists).
- Keep it simple: this is a small trusted group, so don't build elaborate permission systems, rate limiting, or privacy settings beyond what's specified.
- Use subagents in parallel for independent sub-parts of your feature set, then integrate and review their work yourself.
- Write unit tests for logic and at least one Playwright e2e test per page you own (use npm run db:seed:demo for multi-user scenarios).
- Done means: build, typecheck, lint, and tests all pass on your branch; commit with clear messages and push your branch. Do not merge into main.
- Finish with a summary: what you built, files changed, anything in CHANGE_REQUESTS.md, exported functions other sessions might use, and known gaps.

YOUR SCOPE: the social layer. You own /src/app/friends/**, /src/app/feed/**, /src/app/leaderboard/**, /src/app/challenges/**, /src/app/u/**, /src/features/social/**. Stage 0 already built invites, onboarding, profiles, settings, and admin — don't rebuild those. Compute stats directly from the shared tables (attempts, study_sessions, review_items, recognition_attempts, mock_sessions); if another session's exported helper (e.g. computeMastery) isn't on your branch yet, write a local version behind the documented signature and mark it TODO for Stage 2.

Profiles (/u/[username]):
- Header: avatar, display name, username, bio, joined date, friend status button (Add friend / Requested / Accept / Friends / Unfriend).
- Any member can see the header. Accepted friends (and the user themselves) also see: current streak, hours this week, problems solved per language, patterns mastered, mastery heatmap (C++ / Python / combined), recent activity, and their solved problems list (respecting share_solutions_with_friends) linking to the problem page.
- On another member's profile, a "Compare with me" toggle overlays our two mastery heatmaps and shows patterns they've mastered that I haven't.

Friends (/friends):
- Tabs: my friends, incoming requests (accept/decline), sent requests (cancel), and "find members" — a list of all members with search by username/display name and an Add friend button. With fewer than 10 people a plain list is fine.
- Server actions: sendFriendRequest, respondToRequest, cancelRequest, unfriend.
- Auto-friend: when someone joins via an invite, make them friends with the inviter automatically (if Stage 0 didn't wire this, implement it as a function and note the hook point in CHANGE_REQUESTS.md).

Feed (/feed):
- Reverse-chronological activity_events from me and my friends, rendered per type with friendly copy, e.g. "Sam solved Two Sum II in Python in 12 min", "Alex mastered the Sliding Window template in C++", "Priya hit a 30-day streak". Link to the relevant problem/pattern/profile.
- Emoji reactions from a small fixed set (🔥 👏 💪 🧠 😂), toggleable, showing who reacted. Simple pagination ("load more").
- Unread dot in the nav is out of scope; keep it simple.

Leaderboard (/leaderboard):
- Among me + my friends: this week's hours, problems solved this week, current streak, total patterns mastered, best sprint score. Tabs per metric, with this-week and all-time toggles where meaningful. Language filter where it applies.

Challenges (/challenges):
- From a problem (provide a ChallengeButton component in /src/features/social/components that takes problemId; Stage 2 will place it on problem pages) or from /challenges directly: pick a friend, optional language, optional message. Creates a challenge and posts challenge_sent.
- /challenges: incoming (accept / decline; accepted ones link to /problems/[slug]?language=<lang>&challenge=<id>), sent (with status), completed. A challenge auto-completes when the recipient submits a solved_clean or solved_hints attempt for that problem (in the right language if specified) after accepting — implement completeChallengesForAttempt(attemptId) in /src/features/social/challenges.ts for Stage 2 to call from the attempt flow, and post challenge_completed. Completed challenges show both people's time and outcome side by side.

Seed: extend your e2e tests using npm run db:seed:demo data to cover friending, feed reactions, leaderboard, and a full challenge round-trip.

Use PORT=3005 for any dev server or e2e tests you run, and sign in with the loginAs helper described in the Testing section of CONTRACTS.md.
Other sessions are running tests against the same database at the same time. Demo and test data is already seeded, so do not run db:seed:demo, db:unseed:demo, or any migrations. Tests must create any extra data they need with unique identifiers and clean it up afterwards, and must never delete or modify the demo/test users' profiles or their friendship with each other.



Prompt: Stage 2 (Integration + Production deployment)

You are integrating "Mnemo". Six feature branches were built in parallel against the contracts in /docs/CONTRACTS.md: feat/content, feat/patterns-drills, feat/problems-mistakes, feat/review-dashboard, feat/sprints-flashcards-mock, feat/social.

1. Read CONTRACTS.md and every branch's /docs/CHANGE_REQUESTS.md entries. Decide which to accept; implement accepted ones in the shared layer (schema migration, lib/*, shared components) and update CONTRACTS.md.
2. Merge into main one at a time in this order: content, patterns-drills, problems-mistakes, sprints-flashcards-mock, review-dashboard, social. After each merge: resolve conflicts, run typecheck, lint, unit tests, and build.
3. Wire the cross-session hooks and replace TODO stubs:
   - Dashboard mistake panel -> real getMistakeStats.
   - Social profile pages -> real computeMastery and getSprintStats.
   - Place ChallengeButton on /problems/[slug]; call completeChallengesForAttempt from the attempt save flow (including mock attempts); handle the ?challenge=<id> param on problem pages with a banner.
   - Auto-friend inviter and invitee on join, if not already wired.
   - Make sure the friends' solutions panel only appears after the viewer has attempted the problem.
4. Run migrations and seed against the dev database; fix any seed/validation errors.
5. Use parallel subagents for an end-to-end QA pass, one per area: (a) patterns + drills, (b) problems + mistakes + friends' solutions, (c) today queue + session builder + dashboard, (d) sprints + flashcards + mock, (e) invites + onboarding + admin + friends + feed + leaderboard + challenges with at least two test accounts, (f) mobile responsiveness, dark/light mode, and auth redirects across all routes. Each runs the Playwright suite for its area, manually exercises flows, and reports bugs. Fix all bugs, then rerun everything.
6. Consistency: all features record study sessions, go through src/lib/srs, and post the documented activity events; the /today queue picks up items from every feature; the feed renders every event type; nav works everywhere.
7. Language pass: switch the global toggle between C++ and Python and verify every code feature follows it, per-item overrides work, and C++ and Python review items are scheduled independently. Add a Playwright test running one full flow in each language.
8. Access pass (keep it simple, as specified): unauthenticated users only reach /login, /invite/[token], and the landing page; uninvited sign-ins are turned away; used, revoked, and expired invites are rejected; members can't modify other members' data; non-friends only see profile headers; /admin is admin-only.
9. Free-tier pass: nothing uses a paid service or key-based API, Monaco is lazy-loaded, lists paginate, no function runs near the Vercel Hobby timeout, the keepalive workflow is present and passing. Document expected monthly usage for ~10 users in the README.
10. Make sure npm run db:seed:demo can never run against production (require an explicit --allow-demo flag and refuse if NODE_ENV=production).
11. Push main. Tell me exactly what to configure for production (env vars, migrations and seed against production), then verify the production URL works once I confirm it's deployed.

Finish with a summary of merges, accepted/rejected change requests, bugs fixed, and remaining known issues.
