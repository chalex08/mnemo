/**
 * Compile-checks every pattern template and runs the cross-language smoke tests.
 *
 *   npx tsx content/check-templates.ts                 # all patterns in content/patterns.json
 *   npx tsx content/check-templates.ts --only a,b      # just these slugs
 *   npx tsx content/check-templates.ts --file x.json   # another patterns file (same shape)
 *
 * For each pattern:
 *   - C++: PRELUDE + templateCpp is checked with `g++ -std=c++20 -fsyntax-only`.
 *     Templates are LeetCode-style snippets: no #includes and no `using namespace std;` (the prelude adds both).
 *   - Python: templatePython is checked with `python3 -m py_compile`. Templates carry their own imports.
 *   - Smoke test (optional, content/smoke/<slug>.cpp and .py): the C++ file is appended to PRELUDE + template
 *     and must define main(); the .py file is appended to the template. Both are run and their stdout must match
 *     exactly, which proves the two templates behave identically on the same inputs.
 *
 * Needs g++ (GCC >= 11) and Python 3 on PATH. Override with CXX=... / PYTHON=... .
 * Exits non-zero on any compile error, runtime error or output mismatch.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PRELUDE = "#include <bits/stdc++.h>\nusing namespace std;\n";
const CONTENT_DIR = import.meta.dirname;
const SMOKE_DIR = path.join(CONTENT_DIR, "smoke");

type PatternTemplates = { slug: string; templateCpp?: string; templatePython?: string };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function run(cmd: string, args: string[], opts: { cwd?: string } = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", cwd: opts.cwd, timeout: 60_000 });
  return { ok: r.status === 0 && !r.error, out: (r.stdout ?? "").replace(/\r\n/g, "\n"), err: `${r.stderr ?? ""}${r.error?.message ?? ""}` };
}

function pickPython(): string {
  if (process.env.PYTHON) return process.env.PYTHON;
  for (const cand of ["python3", "python"]) if (run(cand, ["--version"]).ok) return cand;
  throw new Error("Python 3 not found (set PYTHON=...)");
}

const CXX = process.env.CXX ?? "g++";
const PY = pickPython();
const CXXFLAGS = ["-std=c++20", "-Wall", "-Wextra", "-Werror=return-type"];

const file = path.resolve(arg("--file") ?? path.join(CONTENT_DIR, "patterns.json"));
const only = arg("--only")?.split(",").map((s) => s.trim()).filter(Boolean);
const patterns = (JSON.parse(readFileSync(file, "utf8")) as PatternTemplates[]).filter((p) => !only || only.includes(p.slug));

const work = mkdtempSync(path.join(tmpdir(), "mnemo-templates-"));
const failures: string[] = [];
let smokeCount = 0;

try {
  for (const p of patterns) {
    const fail = (what: string, detail: string) => failures.push(`${p.slug}: ${what}\n${detail.trim().split("\n").slice(0, 25).join("\n")}`);
    const cpp = p.templateCpp ?? "";
    const py = p.templatePython ?? "";
    if (!cpp.trim()) fail("missing templateCpp", "");
    if (!py.trim()) fail("missing templatePython", "");

    // 1. Syntax / compile checks.
    if (cpp.trim()) {
      const f = path.join(work, `${p.slug}.cpp`);
      writeFileSync(f, PRELUDE + cpp);
      const r = run(CXX, [...CXXFLAGS, "-fsyntax-only", f]);
      if (!r.ok) fail("C++ template does not compile", r.err);
    }
    if (py.trim()) {
      const f = path.join(work, `${p.slug}.py`);
      writeFileSync(f, py);
      const r = run(PY, ["-m", "py_compile", f]);
      if (!r.ok) fail("Python template does not compile", r.err);
    }

    // 2. Smoke tests: same inputs, identical stdout in both languages.
    const smokeCpp = path.join(SMOKE_DIR, `${p.slug}.cpp`);
    const smokePy = path.join(SMOKE_DIR, `${p.slug}.py`);
    const hasCpp = existsSync(smokeCpp);
    const hasPy = existsSync(smokePy);
    if (hasCpp !== hasPy) fail("smoke test exists for only one language", "");
    if (!hasCpp || !hasPy) continue;
    smokeCount++;

    const src = path.join(work, `${p.slug}-smoke.cpp`);
    const exe = path.join(work, `${p.slug}-smoke${process.platform === "win32" ? ".exe" : ""}`);
    writeFileSync(src, `${PRELUDE}${cpp}\n// ---- smoke ----\n${readFileSync(smokeCpp, "utf8")}`);
    const built = run(CXX, [...CXXFLAGS, "-O1", src, "-o", exe]);
    if (!built.ok) {
      fail("C++ smoke test does not build", built.err);
      continue;
    }
    const cppRun = run(exe, []);
    if (!cppRun.ok) fail("C++ smoke test failed at runtime", cppRun.err);

    const pyFile = path.join(work, `${p.slug}_smoke.py`);
    writeFileSync(pyFile, `${py}\n# ---- smoke ----\n${readFileSync(smokePy, "utf8")}`);
    const pyRun = run(PY, [pyFile]);
    if (!pyRun.ok) fail("Python smoke test failed at runtime", pyRun.err);

    if (cppRun.ok && pyRun.ok) {
      if (!cppRun.out.trim()) fail("smoke test printed nothing", "");
      else if (cppRun.out !== pyRun.out) fail("C++ and Python smoke output differ", `--- C++\n${cppRun.out}--- Python\n${pyRun.out}`);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(`Checked ${patterns.length} pattern(s) x 2 languages; ${smokeCount} cross-language smoke test(s). [${CXX}, ${PY}]`);
if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n\n${failures.join("\n\n")}`);
  process.exit(1);
}
console.log("All templates OK.");
