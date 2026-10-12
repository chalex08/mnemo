import { describe, it, expect } from "vitest";
import {
  DEDENT,
  INDENT,
  NEWLINE,
  normalizeCode,
  similarity,
  similarityPercent,
  stripComments,
  tokenize,
} from "./normalize";

const CPP_TWO_POINTERS = `// Pair with target sum in a sorted array; returns indices or {-1, -1}.
pair<int, int> twoPointers(const vector<int>& a, int target) {
    int lo = 0, hi = (int)a.size() - 1;
    while (lo < hi) {
        long long sum = (long long)a[lo] + a[hi];
        if (sum == target) return {lo, hi};
        if (sum < target) ++lo;   // need a bigger sum
        else --hi;                // need a smaller sum
    }
    return {-1, -1};
}
`;

const PY_TWO_POINTERS = `def two_pointers(a: list[int], target: int) -> tuple[int, int]:
    """Pair with target sum in a sorted list; returns indices or (-1, -1)."""
    lo, hi = 0, len(a) - 1
    while lo < hi:
        s = a[lo] + a[hi]
        if s == target:
            return lo, hi
        if s < target:
            lo += 1  # need a bigger sum
        else:
            hi -= 1  # need a smaller sum
    return -1, -1
`;

/** Re-indents every leading 4-space group as `unit`. */
function reindent(code: string, unit: string): string {
  return code.replace(/^((?: {4})+)/gm, (m) => unit.repeat(m.length / 4));
}

describe("tokenize (C++)", () => {
  it("ignores whitespace entirely", () => {
    expect(tokenize("a+b", "cpp")).toEqual(tokenize("a   +\n\tb", "cpp"));
    expect(normalizeCode("int x=a[i]+1;", "cpp")).toBe("int x = a [ i ] + 1 ;");
  });

  it("drops // and /* */ comments", () => {
    const code = "int x = 1; // set x\n/* block\n comment */ int y = 2; /* inline */";
    expect(tokenize(code, "cpp")).toEqual(["int", "x", "=", "1", ";", "int", "y", "=", "2", ";"]);
  });

  it("keeps comment markers inside string, char and raw string literals", () => {
    const code = `auto s = "http://x /* y */"; char c = '/'; auto r = R"(a // b)"; auto d = R"x(q)" )x";`;
    const tokens = tokenize(code, "cpp");
    expect(tokens).toContain('"http://x /* y */"');
    expect(tokens).toContain("'/'");
    expect(tokens).toContain('R"(a // b)"');
    expect(tokens).toContain('R"x(q)" )x"');
    expect(tokenize(`"a\\"b // c"`, "cpp")).toEqual([`"a\\"b // c"`]);
  });

  it("uses maximal munch for operators and keeps number literals whole", () => {
    expect(tokenize("x<<=1; p->q; a::b; i++; a&&b; c!=d; e>=f; g-=2;", "cpp")).toEqual([
      "x", "<<=", "1", ";", "p", "->", "q", ";", "a", "::", "b", ";", "i", "++", ";",
      "a", "&&", "b", ";", "c", "!=", "d", ";", "e", ">=", "f", ";", "g", "-=", "2", ";",
    ]);
    expect(tokenize("1e9 0x1F 10LL 1.5f 1'000'000 .5 1e-5", "cpp")).toEqual([
      "1e9", "0x1F", "10LL", "1.5f", "1'000'000", ".5", "1e-5",
    ]);
  });

  it("keeps preprocessor lines as one collapsed token", () => {
    expect(tokenize("#include  <vector>\n#include<bits/stdc++.h> // all\nint x;", "cpp")).toEqual([
      "#include <vector>", "#include <bits/stdc++.h>", "int", "x", ";",
    ]);
  });
});

describe("tokenize (Python)", () => {
  it("tokenizes Python 2 with the Python scanner (comments dropped, indentation kept)", () => {
    const py2 = "for i in xrange(n):  # loop\n    print i\n";
    expect(tokenize(py2, "python2")).toEqual([
      "for", "i", "in", "xrange", "(", "n", ")", ":", NEWLINE, INDENT, "print", "i", NEWLINE, DEDENT,
    ]);
    expect(stripComments(py2, "python2")).not.toContain("#");
  });

  it("emits NEWLINE / INDENT / DEDENT structure", () => {
    expect(tokenize("if x:\n    y = 1\nz", "python")).toEqual([
      "if", "x", ":", NEWLINE, INDENT, "y", "=", "1", NEWLINE, DEDENT, "z", NEWLINE,
    ]);
  });

  it("treats 2-space, 4-space and tab indentation identically", () => {
    const two = reindent(PY_TWO_POINTERS, "  ");
    const tabs = reindent(PY_TWO_POINTERS, "\t");
    expect(tokenize(two, "python")).toEqual(tokenize(PY_TWO_POINTERS, "python"));
    expect(tokenize(tabs, "python")).toEqual(tokenize(PY_TWO_POINTERS, "python"));
    expect(similarity(two, PY_TWO_POINTERS, "python")).toBe(1);
  });

  it("is sensitive to nesting: dedenting a line out of a loop changes the result", () => {
    const moved = PY_TWO_POINTERS.replace(
      "        s = a[lo] + a[hi]\n",
      "    s = a[lo] + a[hi]\n",
    ).replace("    while lo < hi:\n", "    while lo < hi:\n        pass\n");
    const inLoop = "for x in xs:\n    total += x\n    count += 1\n";
    const outOfLoop = "for x in xs:\n    total += x\ncount += 1\n";
    expect(normalizeCode(inLoop, "python")).not.toBe(normalizeCode(outOfLoop, "python"));
    expect(similarity(inLoop, outOfLoop, "python")).toBeLessThan(1);
    expect(similarity(moved, PY_TWO_POINTERS, "python")).toBeLessThan(1);
  });

  it("drops # comments but not # inside strings", () => {
    expect(tokenize("x = 1  # comment\n# whole line\ny = '#not' + \"a # b\"", "python")).toEqual([
      "x", "=", "1", NEWLINE, "y", "=", "'#not'", "+", '"a # b"', NEWLINE,
    ]);
  });

  it("drops module, def and class docstrings (single, triple, multi-line, prefixed)", () => {
    const withDocs = `"""Module docstring."""
class Foo:
    '''Class doc
    spanning lines.'''
    def bar(self):
        r"""Raw doc with "quotes" inside."""
        return 1
async def baz():
    'single'
    return 2
`;
    const without = `class Foo:
    def bar(self):
        return 1
async def baz():
    return 2
`;
    expect(tokenize(withDocs, "python")).toEqual(tokenize(without, "python"));
  });

  it("keeps non-docstring strings", () => {
    expect(tokenize('x = """not a docstring"""', "python")).toContain('"""not a docstring"""');
    expect(tokenize('print(f"{x}")', "python")).toContain('f"{x}"');
  });

  it("ignores blank and comment-only lines", () => {
    const a = "def f():\n    x = 1\n\n    # note\n\n    return x\n";
    const b = "def f():\n    x = 1\n    return x\n";
    expect(tokenize(a, "python")).toEqual(tokenize(b, "python"));
  });

  it("joins bracket and backslash continuation lines", () => {
    const split = "total = f(a,\n          b,\n    c) + \\\n    d\nnext_line = 1\n";
    const joined = "total = f(a, b, c) + d\nnext_line = 1\n";
    expect(tokenize(split, "python")).toEqual(tokenize(joined, "python"));
    expect(tokenize(split, "python")).not.toContain(INDENT);
  });

  it("is lenient about inconsistent dedents", () => {
    const code = "if a:\n        b\n    c\nd\n";
    expect(() => tokenize(code, "python")).not.toThrow();
    const tokens = tokenize(code, "python");
    expect(tokens.filter((t) => t === INDENT)).toHaveLength(1);
    expect(tokens.filter((t) => t === DEDENT)).toHaveLength(1);
  });
});

describe("similarity", () => {
  it("is 1 for identical code and for formatting-only differences", () => {
    expect(similarity(CPP_TWO_POINTERS, CPP_TWO_POINTERS, "cpp")).toBe(1);
    const reformatted = CPP_TWO_POINTERS.replace(/\/\/.*$/gm, "").replace(/\s+/g, " ");
    expect(similarity(reformatted, CPP_TWO_POINTERS, "cpp")).toBe(1);
    expect(similarityPercent(PY_TWO_POINTERS, PY_TWO_POINTERS, "python")).toBe(100);
  });

  it("is high but below 1 for a small mistake", () => {
    const typo = CPP_TWO_POINTERS.replace("++lo", "--lo");
    const score = similarity(typo, CPP_TWO_POINTERS, "cpp");
    expect(score).toBeLessThan(1);
    expect(score).toBeGreaterThan(0.95);
  });

  it("is low for totally different code", () => {
    const other = "struct DSU { vector<int> p; int find(int x) { return p[x] == x ? x : p[x] = find(p[x]); } };";
    expect(similarity(other, CPP_TWO_POINTERS, "cpp")).toBeLessThan(0.5);
    expect(similarityPercent("import heapq\nheapq.heappush(h, 3)", PY_TWO_POINTERS, "python")).toBeLessThan(30);
  });

  it("handles empty inputs", () => {
    expect(similarity("", "", "cpp")).toBe(1);
    expect(similarity("  // only a comment\n", "", "cpp")).toBe(1);
    expect(similarity("", PY_TWO_POINTERS, "python")).toBe(0);
    expect(similarity(CPP_TWO_POINTERS, "   ", "cpp")).toBe(0);
  });

  it("falls back to multiset overlap for huge inputs without freezing", () => {
    const big = "x = a + b\n".repeat(1000); // 6000 tokens -> 36M cells
    const shuffled = "b + a = x\n".repeat(1000);
    const score = similarity(big, shuffled, "python");
    expect(score).toBeGreaterThan(0.9);
    expect(score).toBeLessThanOrEqual(1);
  });
});

describe("robustness", () => {
  const malformed = [
    '"unterminated string',
    "/* unterminated comment",
    "R\"delim(unterminated raw",
    "'''unterminated triple\nstill going",
    "def f(:\n  ))))\n\t\t  x\\",
    "\\",
    "#",
    "'",
    "0x",
    "\u0000\uffff\r\r\n\t",
  ];
  it.each(malformed)("does not throw on %j", (code) => {
    for (const language of ["cpp", "python"] as const) {
      expect(() => tokenize(code, language)).not.toThrow();
      expect(() => stripComments(code, language)).not.toThrow();
      expect(() => similarity(code, CPP_TWO_POINTERS, language)).not.toThrow();
    }
  });

  it("does not let an unterminated C++ string swallow following lines", () => {
    expect(tokenize('a = "oops\nb = 1;', "cpp")).toEqual(['a', "=", '"oops', "b", "=", "1", ";"]);
  });
});

describe("stripComments", () => {
  it("removes C++ comments while preserving formatting", () => {
    expect(stripComments(CPP_TWO_POINTERS, "cpp")).toBe(`pair<int, int> twoPointers(const vector<int>& a, int target) {
    int lo = 0, hi = (int)a.size() - 1;
    while (lo < hi) {
        long long sum = (long long)a[lo] + a[hi];
        if (sum == target) return {lo, hi};
        if (sum < target) ++lo;
        else --hi;
    }
    return {-1, -1};
}
`);
  });

  it("removes Python comments and docstrings while preserving indentation", () => {
    expect(stripComments(PY_TWO_POINTERS, "python")).toBe(`def two_pointers(a: list[int], target: int) -> tuple[int, int]:
    lo, hi = 0, len(a) - 1
    while lo < hi:
        s = a[lo] + a[hi]
        if s == target:
            return lo, hi
        if s < target:
            lo += 1
        else:
            hi -= 1
    return -1, -1
`);
  });

  it("removes multi-line comments/docstrings and comment-only lines, keeping blank lines", () => {
    const cpp = "int a;\n\n/*\n * Doc block\n */\n\n\nint b; /* x */ int c;\n";
    expect(stripComments(cpp, "cpp")).toBe("int a;\n\nint b; int c;\n");
    const py = '"""\nModule doc.\n"""\n\nimport os\n\n\ndef f():\n    """\n    Doc.\n    """\n    # note\n    return os\n';
    expect(stripComments(py, "python")).toBe("import os\n\ndef f():\n    return os\n");
  });

  it("does not break strings containing comment markers", () => {
    const cpp = 'string u = "http://a.b/*c*/"; // real\n';
    expect(stripComments(cpp, "cpp")).toBe('string u = "http://a.b/*c*/";\n');
    const py = "s = '# not a comment'  # real\n";
    expect(stripComments(py, "python")).toBe("s = '# not a comment'\n");
  });

  it("does not glue tokens together and respects the trailing newline", () => {
    expect(stripComments("a/**/b", "cpp")).toBe("a b");
    expect(stripComments("x = 1\r\n# c\r\ny = 2\r\n", "python")).toBe("x = 1\r\ny = 2\r\n");
    expect(stripComments("// only\n", "cpp")).toBe("");
  });
});
