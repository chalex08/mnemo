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
 *   - Python 3: templatePython is checked with `python3 -m py_compile`. Templates carry their own imports.
 *   - Python 2: templatePython2 is checked with `python2 -m py_compile` (Python 2.7). Templates carry their own imports.
 *   - Smoke test (optional, content/smoke/<slug>.cpp, <slug>.py and <slug>.py2.py): the C++ file is appended to
 *     PRELUDE + template and must define main(); each Python file is appended to its template. All three are run
 *     and their stdout must match exactly, which proves the templates behave identically on the same inputs.
 *
 * Needs g++ (GCC >= 11), Python 3 and Python 2.7 on PATH. Override with CXX=... / PYTHON=... / PYTHON2=... .
 * Exits non-zero on any compile error, runtime error or output mismatch.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PRELUDE = "#include <bits/stdc++.h>\nusing namespace std;\n";
const CONTENT_DIR = import.meta.dirname;
const SMOKE_DIR = path.join(CONTENT_DIR, "smoke");

type PatternTemplates = { slug: string; templateCpp?: string; templatePython?: string; templatePython2?: string };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function run(cmd: string, args: string[], opts: { cwd?: string } = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", cwd: opts.cwd, timeout: 60_000 });
  return { ok: r.status === 0 && !r.error, out: (r.stdout ?? "").replace(/\r\n/g, "\n"), err: `${r.stderr ?? ""}${r.error?.message ?? ""}` };
}

/** First candidate whose `--version` reports `major` (Python 2 prints its version on stderr). */
function pickPython(major: 2 | 3, envVar: string, candidates: string[][]): string[] {
  const fromEnv = process.env[envVar];
  if (fromEnv) return [fromEnv];
  for (const cand of candidates) {
    const r = run(cand[0], [...cand.slice(1), "--version"]);
    if (r.ok && new RegExp(`Python ${major}\\.`).test(r.out + r.err)) return cand;
  }
  throw new Error(`Python ${major} not found (set ${envVar}=...)`);
}

const CXX = process.env.CXX ?? "g++";
const PY3 = pickPython(3, "PYTHON", [["python3"], ["python"]]);
const PY2 = pickPython(2, "PYTHON2", [["python2"], ["python2.7"], ["py", "-2"], ["python"]]);
const CXXFLAGS = ["-std=c++20", "-Wall", "-Wextra", "-Werror=return-type"];

const PYTHONS = [
  { name: "Python 3", field: "templatePython", cmd: PY3, smoke: (slug: string) => `${slug}.py` },
  { name: "Python 2", field: "templatePython2", cmd: PY2, smoke: (slug: string) => `${slug}.py2.py` },
] as const;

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
    if (!cpp.trim()) fail("missing templateCpp", "");

    // 1. Syntax / compile checks.
    if (cpp.trim()) {
      const f = path.join(work, `${p.slug}.cpp`);
      writeFileSync(f, PRELUDE + cpp);
      const r = run(CXX, [...CXXFLAGS, "-fsyntax-only", f]);
      if (!r.ok) fail("C++ template does not compile", r.err);
    }
    for (const py of PYTHONS) {
      const src = p[py.field] ?? "";
      if (!src.trim()) {
        fail(`missing ${py.field}`, "");
        continue;
      }
      const f = path.join(work, `${p.slug}_${py.field}.py`);
      writeFileSync(f, src);
      const r = run(py.cmd[0], [...py.cmd.slice(1), "-m", "py_compile", f]);
      if (!r.ok) fail(`${py.name} template does not compile`, r.err);
    }

    // 2. Smoke tests: same inputs, identical stdout in every language.
    const smokeCpp = path.join(SMOKE_DIR, `${p.slug}.cpp`);
    const smokePys = PYTHONS.map((py) => path.join(SMOKE_DIR, py.smoke(p.slug)));
    const present = [smokeCpp, ...smokePys].map((f) => existsSync(f));
    if (present.some(Boolean) && !present.every(Boolean)) fail("smoke test is missing for some languages", "");
    if (!present.every(Boolean)) continue;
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

    PYTHONS.forEach((py, i) => {
      const pyFile = path.join(work, `${p.slug}_${py.field}_smoke.py`);
      writeFileSync(pyFile, `${p[py.field] ?? ""}\n# ---- smoke ----\n${readFileSync(smokePys[i], "utf8")}`);
      const pyRun = run(py.cmd[0], [...py.cmd.slice(1), pyFile]);
      if (!pyRun.ok) fail(`${py.name} smoke test failed at runtime`, pyRun.err);
      else if (cppRun.ok && cppRun.out !== pyRun.out) fail(`C++ and ${py.name} smoke output differ`, `--- C++\n${cppRun.out}--- ${py.name}\n${pyRun.out}`);
    });
    if (cppRun.ok && !cppRun.out.trim()) fail("smoke test printed nothing", "");
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(
  `Checked ${patterns.length} pattern(s) x 3 languages; ${smokeCount} cross-language smoke test(s). [${CXX}, ${PY3.join(" ")}, ${PY2.join(" ")}]`,
);
if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n\n${failures.join("\n\n")}`);
  process.exit(1);
}
console.log("All templates OK.");
