# Seed content

JSON arrays seeded by `npm run db:seed` (format: `docs/CONTRACTS.md` section 14, schema: `src/db/seed/content-schema.ts`).

| File | Contents |
|---|---|
| `patterns.json` | 27 patterns in learning order, each with parallel C++, Python 3 and Python 2 (2.7) templates |
| `problems.json` | NeetCode 150 (75 also tagged `blind75`), with original summaries |
| `flashcards.json` | `trigger`, `complexity` and `syntax` decks (syntax split into `cpp` / `python` (Python 3) / `python2`) |
| `recognition.json` | Original scenarios; the answer is a pattern, a data structure and a complexity |

## Checks

```sh
npx tsx content/validate.ts          # seed schema, cross-references, content rules
npx tsx content/check-templates.ts   # g++ -std=c++20 + py_compile (Python 3 and 2) every template, run smoke tests
```

`check-templates.ts` needs `g++`, Python 3 and Python 2.7 on PATH (or `CXX=` / `PYTHON=` / `PYTHON2=`). The smoke
tests in `smoke/<slug>.cpp`, `<slug>.py` (Python 3) and `<slug>.py2.py` (Python 2) are appended to each template.
All three programs must print identical output.

## Conventions

- Keys and slugs never change: rows are upserted by slug, or by a UUID derived from `key`.
- C++ templates are LeetCode-style, with no `#include` and no `using namespace std;`. Python templates include their imports.
- Templates use the most common, widely known idioms, not clever ones: plain helper functions instead of recursive
  lambdas, `sort(v.begin(), v.end())` instead of `ranges::`, no walrus / `__slots__` / local annotations in Python 3.
  Python 2 templates are idiomatic 2.7 (`xrange`, `class X(object)`, no `nonlocal` / `lru_cache`, `/` floors on ints).
- Paired syntax cards ask the same operation in every language. They use the keys `syntax.<pair-key>.cpp`,
  `syntax.<pair-key>.python` and `syntax.<pair-key>.python2`, because the schema has no pair column yet (CR-002).
- Near-miss recognition pairs, `recog-nm-<name>-a` and `-b`, read alike but have different answers.
