# Seed content

JSON arrays seeded by `npm run db:seed` (format: `docs/CONTRACTS.md` section 14, schema: `src/db/seed/content-schema.ts`).

| File | Contents |
|---|---|
| `patterns.json` | 27 patterns in learning order, each with parallel C++20 and Python 3 templates |
| `problems.json` | NeetCode 150 (75 also tagged `blind75`), with original summaries |
| `flashcards.json` | `trigger`, `complexity` and `syntax` decks (syntax split into `cpp` / `python`) |
| `recognition.json` | Original scenarios; the answer is a pattern, a data structure and a complexity |

## Checks

```sh
npx tsx content/validate.ts          # seed schema, cross-references, content rules
npx tsx content/check-templates.ts   # g++ -std=c++20 + py_compile every template, run smoke tests
```

`check-templates.ts` needs `g++` and Python 3 on PATH. The smoke tests in `smoke/<slug>.cpp|.py` are appended
to each template. Both programs must print identical output.

## Conventions

- Keys and slugs never change: rows are upserted by slug, or by a UUID derived from `key`.
- C++ templates are LeetCode-style, with no `#include` and no `using namespace std;`. Python templates include their imports.
- Paired syntax cards ask the same operation in both languages. They use the keys `syntax.<pair-key>.cpp` and
  `syntax.<pair-key>.python`, because the schema has no pair column yet (CR-002).
- Near-miss recognition pairs, `recog-nm-<name>-a` and `-b`, read alike but have different answers.
