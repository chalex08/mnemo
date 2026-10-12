/**
 * Code normalisation for template drills: turns C++ / Python (3 and 2) source into a whitespace- and
 * comment-insensitive token stream, scores how close a typed attempt is to the canonical
 * template, and strips comments for the "hide comments" reference toggle.
 * Pure and dependency-free, so it is safe on both client and server.
 */
import { isPythonLanguage, type Language } from "@/lib/language";

/** Synthetic Python token emitted when a block's indentation increases. */
export const INDENT = "\u0000INDENT";
/** Synthetic Python token emitted when a block's indentation decreases. */
export const DEDENT = "\u0000DEDENT";
/** Synthetic Python token emitted at the end of each logical line. */
export const NEWLINE = "\u0000NEWLINE";

/** Above this many LCS cells, `similarity` falls back to a cheaper multiset overlap. */
const MAX_LCS_CELLS = 4_000_000;

/** Half-open source range [start, end) of a comment or docstring. */
type Range = { start: number; end: number };

// ---------------------------------------------------------------------------
// Shared scanner helpers
// ---------------------------------------------------------------------------

function isIdentStart(ch: string): boolean {
  return /^[A-Za-z_$\u0080-￿]$/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /^[A-Za-z0-9_$\u0080-￿]$/.test(ch);
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

/** Whitespace other than "\n" (newlines are significant to the Python scanner). */
function isInlineSpace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\v";
}

/** Longest operator from `ops` (sorted longest-first) starting at `i`, or null. */
function matchOperator(code: string, i: number, ops: readonly string[]): string | null {
  for (const op of ops) {
    if (code.startsWith(op, i)) return op;
  }
  return null;
}

/** Normalises CRLF / lone CR line endings to "\n". */
function normalizeNewlines(code: string): string {
  return code.replace(/\r\n?/g, "\n");
}

/**
 * End index (exclusive) of a numeric literal starting at `i`. Consumes digits, letters
 * (hex digits, suffixes like LL / f / j), "_", "." and exponent signs; `allowQuoteSeparators`
 * enables C++14 digit separators (1'000'000).
 */
function scanNumber(code: string, i: number, allowQuoteSeparators: boolean): number {
  const n = code.length;
  const hex = code.charAt(i) === "0" && /[xX]/.test(code.charAt(i + 1));
  const exponent = hex ? /[pP]/ : /[eE]/;
  let j = i;
  while (j < n) {
    const ch = code.charAt(j);
    if (/[0-9A-Za-z_.]/.test(ch)) {
      j++;
      if (exponent.test(ch) && /[+-]/.test(code.charAt(j))) j++;
      continue;
    }
    if (allowQuoteSeparators && ch === "'" && /[0-9A-Za-z]/.test(code.charAt(j + 1))) {
      j++;
      continue;
    }
    break;
  }
  return j;
}

/**
 * End index (exclusive) of a single-line quoted literal whose opening quote is at `i`.
 * Backslash escapes are honoured; an unterminated literal stops at the end of the line.
 */
function scanQuoted(code: string, i: number, quote: string): number {
  const n = code.length;
  let j = i + 1;
  while (j < n) {
    const ch = code.charAt(j);
    if (ch === "\\") {
      j += 2;
    } else if (ch === quote) {
      return j + 1;
    } else if (ch === "\n") {
      return j;
    } else {
      j++;
    }
  }
  return n;
}

// ---------------------------------------------------------------------------
// C++
// ---------------------------------------------------------------------------

const CPP_OPERATORS = [
  "<=>", "<<=", ">>=", "->*", "...",
  "::", "->", "++", "--", "&&", "||", "==", "!=", "<=", ">=", "+=", "-=", "*=", "/=",
  "%=", "&=", "|=", "^=", "<<", ">>", ".*", "##",
] as const;

const CPP_STRING_PREFIXES = new Set(["L", "u", "U", "u8"]);
const CPP_RAW_PREFIXES = new Set(["R", "LR", "uR", "UR", "u8R"]);

type CppScan = { tokens: string[]; comments: Range[] };

/** End index of a `//` comment at `i` (excluding the newline; honours `\` line splices). */
function scanCppLineComment(code: string, i: number): number {
  const n = code.length;
  let j = i;
  while (j < n) {
    const nl = code.indexOf("\n", j);
    if (nl < 0) return n;
    if (nl - 1 >= i + 2 && code.charAt(nl - 1) === "\\") {
      j = nl + 1;
      continue;
    }
    return nl;
  }
  return n;
}

/** End index of a raw string literal whose opening `"` is at `i` (e.g. R"delim(...)delim"). */
function scanCppRawString(code: string, i: number): number {
  const open = code.indexOf("(", i + 1);
  const delim = open < 0 ? "" : code.slice(i + 1, open);
  if (open < 0 || delim.length > 16 || /[\s\\()"]/.test(delim)) {
    return scanQuoted(code, i, '"');
  }
  const close = code.indexOf(`)${delim}"`, open + 1);
  return close < 0 ? code.length : close + delim.length + 2;
}

/** Scans a preprocessor directive starting at `#` into one whitespace-collapsed token. */
function scanCppPreprocessor(code: string, i: number): [string, number] {
  const n = code.length;
  let j = i;
  let buf = "";
  while (j < n) {
    const ch = code.charAt(j);
    if (ch === "\n") break;
    if (ch === "\\" && code.charAt(j + 1) === "\n") {
      buf += " ";
      j += 2;
      continue;
    }
    if (ch === "/" && (code.charAt(j + 1) === "/" || code.charAt(j + 1) === "*")) break;
    if (ch === '"') {
      const end = scanQuoted(code, j, '"');
      buf += code.slice(j, end);
      j = end;
      continue;
    }
    buf += ch;
    j++;
  }
  const token = buf
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^#\s*/, "#")
    .replace(/^(#\w+)\s*(?=[<"])/, "$1 ");
  return [token, j];
}

function scanCpp(code: string): CppScan {
  const tokens: string[] = [];
  const comments: Range[] = [];
  const n = code.length;
  let i = 0;
  let atLineStart = true;

  while (i < n) {
    const ch = code.charAt(i);
    const next = code.charAt(i + 1);

    if (ch === "\n") {
      atLineStart = true;
      i++;
      continue;
    }
    if (isInlineSpace(ch)) {
      i++;
      continue;
    }
    if (ch === "/" && next === "/") {
      const end = scanCppLineComment(code, i);
      comments.push({ start: i, end });
      i = end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const close = code.indexOf("*/", i + 2);
      const end = close < 0 ? n : close + 2;
      comments.push({ start: i, end });
      i = end;
      continue;
    }
    if (ch === "#" && atLineStart) {
      const [token, end] = scanCppPreprocessor(code, i);
      if (token) tokens.push(token);
      atLineStart = false;
      i = end;
      continue;
    }

    atLineStart = false;

    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdentPart(code.charAt(j))) j++;
      const word = code.slice(i, j);
      const after = code.charAt(j);
      if (after === '"' && CPP_RAW_PREFIXES.has(word)) {
        const end = scanCppRawString(code, j);
        tokens.push(code.slice(i, end));
        i = end;
      } else if ((after === '"' || after === "'") && CPP_STRING_PREFIXES.has(word)) {
        const end = scanQuoted(code, j, after);
        tokens.push(code.slice(i, end));
        i = end;
      } else {
        tokens.push(word);
        i = j;
      }
      continue;
    }
    if (isDigit(ch) || (ch === "." && isDigit(next))) {
      const end = scanNumber(code, i, true);
      tokens.push(code.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = scanQuoted(code, i, ch);
      tokens.push(code.slice(i, end));
      i = end;
      continue;
    }
    const op = matchOperator(code, i, CPP_OPERATORS) ?? ch;
    tokens.push(op);
    i += op.length;
  }

  return { tokens, comments };
}

// ---------------------------------------------------------------------------
// Python
// ---------------------------------------------------------------------------

const PY_OPERATORS = [
  "**=", "//=", ">>=", "<<=", "...",
  "->", ":=", "**", "//", "<<", ">>", "<=", ">=", "==", "!=", "+=", "-=", "*=", "/=",
  "%=", "&=", "|=", "^=", "@=",
] as const;

/** String prefixes: r, b, u, f and the two-letter raw combinations (any case). */
const PY_STRING_PREFIX = /^(?:[rRbBuUfF]|[rR][bBfF]|[bBfF][rR])$/;

type PyToken = { kind: "name" | "number" | "string" | "op"; text: string; start: number; end: number };
type PyLine = { indent: number; tokens: PyToken[] };
type PyScan = { lines: PyLine[]; comments: Range[] };

/** End index of a Python string literal whose opening quote is at `i` (single or triple). */
function scanPyString(code: string, i: number): number {
  const quote = code.charAt(i);
  const triple = quote.repeat(3);
  if (!code.startsWith(triple, i)) return scanQuoted(code, i, quote);
  const n = code.length;
  let j = i + 3;
  while (j < n) {
    if (code.charAt(j) === "\\") {
      j += 2;
    } else if (code.startsWith(triple, j)) {
      return j + 3;
    } else {
      j++;
    }
  }
  return n;
}

/**
 * Splits Python source into logical lines (bracket / backslash continuations joined, blank and
 * comment-only lines skipped), each with the indentation width of its first physical line.
 */
function scanPython(code: string): PyScan {
  const lines: PyLine[] = [];
  const comments: Range[] = [];
  const n = code.length;
  let current: PyLine | null = null;
  let depth = 0;
  let measureIndent = true;
  let lineIndent = 0;
  let i = 0;

  const push = (kind: PyToken["kind"], start: number, end: number) => {
    if (current === null) {
      current = { indent: lineIndent, tokens: [] };
      lines.push(current);
    }
    current.tokens.push({ kind, text: code.slice(start, end), start, end });
  };

  while (i < n) {
    if (measureIndent) {
      measureIndent = false;
      let width = 0;
      while (i < n) {
        const ws = code.charAt(i);
        if (ws === " ") width++;
        else if (ws === "\t") width = (Math.floor(width / 8) + 1) * 8;
        else if (ws === "\f") width = 0;
        else if (ws !== "\r" && ws !== "\v") break;
        i++;
      }
      lineIndent = width;
      continue;
    }

    const ch = code.charAt(i);

    if (ch === "\n") {
      i++;
      if (depth > 0) continue;
      current = null;
      measureIndent = true;
      continue;
    }
    if (isInlineSpace(ch)) {
      i++;
      continue;
    }
    if (ch === "#") {
      const nl = code.indexOf("\n", i);
      const end = nl < 0 ? n : nl;
      comments.push({ start: i, end });
      i = end;
      continue;
    }
    if (ch === "\\") {
      if (code.charAt(i + 1) === "\n") {
        i += 2;
      } else {
        push("op", i, i + 1);
        i++;
      }
      continue;
    }
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdentPart(code.charAt(j))) j++;
      const after = code.charAt(j);
      if ((after === '"' || after === "'") && PY_STRING_PREFIX.test(code.slice(i, j))) {
        const end = scanPyString(code, j);
        push("string", i, end);
        i = end;
      } else {
        push("name", i, j);
        i = j;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = scanPyString(code, i);
      push("string", i, end);
      i = end;
      continue;
    }
    if (isDigit(ch) || (ch === "." && isDigit(code.charAt(i + 1)))) {
      const end = scanNumber(code, i, false);
      push("number", i, end);
      i = end;
      continue;
    }
    const op = matchOperator(code, i, PY_OPERATORS) ?? ch;
    if (op === "(" || op === "[" || op === "{") depth++;
    else if (op === ")" || op === "]" || op === "}") depth = Math.max(0, depth - 1);
    push("op", i, i + op.length);
    i += op.length;
  }

  return { lines, comments };
}

/**
 * True if logical line `idx` is a docstring: a statement made only of string literals that is
 * the first statement of the module, or the first statement of a `def` / `class` body.
 */
function isDocstring(lines: PyLine[], idx: number): boolean {
  const line = lines[idx];
  if (line.tokens.length === 0 || !line.tokens.every((t) => t.kind === "string")) return false;
  if (idx === 0) return true;
  const prev = lines[idx - 1];
  const words = prev.tokens.map((t) => t.text);
  const opensDef =
    words[0] === "def" || words[0] === "class" || (words[0] === "async" && words[1] === "def");
  return opensDef && words[words.length - 1] === ":" && line.indent > prev.indent;
}

/** Logical lines with docstrings removed, plus all comment and docstring ranges. */
function analyzePython(code: string): { lines: PyLine[]; removed: Range[] } {
  const { lines, comments } = scanPython(code);
  const kept: PyLine[] = [];
  const removed = [...comments];
  lines.forEach((line, idx) => {
    if (isDocstring(lines, idx)) {
      removed.push({
        start: line.tokens[0].start,
        end: line.tokens[line.tokens.length - 1].end,
      });
    } else {
      kept.push(line);
    }
  });
  return { lines: kept, removed };
}

/** Python tokens with synthetic INDENT / DEDENT / NEWLINE tokens (lenient about bad dedents). */
function tokenizePython(code: string): string[] {
  const { lines } = analyzePython(code);
  const out: string[] = [];
  const stack: number[] = [];
  for (const line of lines) {
    if (stack.length === 0) {
      // The first line sets the base level, so uniformly indented pasted code still matches.
      stack.push(line.indent);
    } else if (line.indent > stack[stack.length - 1]) {
      stack.push(line.indent);
      out.push(INDENT);
    } else if (line.indent < stack[stack.length - 1]) {
      while (stack.length > 1 && line.indent < stack[stack.length - 1]) {
        stack.pop();
        out.push(DEDENT);
      }
      // Inconsistent dedent (between two levels): adopt this width for the current level.
      stack[stack.length - 1] = line.indent;
    }
    for (const token of line.tokens) out.push(token.text);
    out.push(NEWLINE);
  }
  for (let k = 1; k < stack.length; k++) out.push(DEDENT);
  return out;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Normalised token stream for `code`: comments (and Python docstrings) dropped, whitespace
 * ignored, multi-char operators kept whole, string literals as single tokens. Python output
 * includes synthetic INDENT / DEDENT / NEWLINE tokens so nesting matters but indent width does
 * not. Never throws; unterminated literals/comments simply run to the end of the line/input.
 */
export function tokenize(code: string, language: Language): string[] {
  const src = normalizeNewlines(code);
  return isPythonLanguage(language) ? tokenizePython(src) : scanCpp(src).tokens;
}

/** `tokenize` joined with single spaces — two snippets are equivalent iff these are equal. */
export function normalizeCode(code: string, language: Language): string {
  return tokenize(code, language).join(" ");
}

/** Length of the longest common subsequence (O(n*m) time, O(min(n, m)) memory). */
function lcsLength(a: readonly string[], b: readonly string[]): number {
  const [long, short] = a.length >= b.length ? [a, b] : [b, a];
  const row = new Uint32Array(short.length + 1);
  for (const token of long) {
    let diag = 0;
    for (let j = 1; j <= short.length; j++) {
      const up = row[j];
      row[j] = token === short[j - 1] ? diag + 1 : Math.max(up, row[j - 1]);
      diag = up;
    }
  }
  return row[short.length];
}

/** Order-insensitive overlap (sum of per-token min counts): cheap upper bound on the LCS. */
function multisetOverlap(a: readonly string[], b: readonly string[]): number {
  const counts = new Map<string, number>();
  for (const token of a) counts.set(token, (counts.get(token) ?? 0) + 1);
  let common = 0;
  for (const token of b) {
    const count = counts.get(token) ?? 0;
    if (count > 0) {
      common++;
      counts.set(token, count - 1);
    }
  }
  return common;
}

/**
 * Similarity in [0, 1] between two snippets: 2 * LCS / (lenA + lenB) over normalised tokens.
 * Both empty → 1, exactly one empty → 0. Very large inputs fall back to multiset overlap.
 */
export function similarity(a: string, b: string, language: Language): number {
  const ta = tokenize(a, language);
  const tb = tokenize(b, language);
  if (ta.length === 0 && tb.length === 0) return 1;
  if (ta.length === 0 || tb.length === 0) return 0;
  const common =
    ta.length * tb.length > MAX_LCS_CELLS ? multisetOverlap(ta, tb) : lcsLength(ta, tb);
  return (2 * common) / (ta.length + tb.length);
}

/** `similarity` as a whole-number percentage (0–100). */
export function similarityPercent(a: string, b: string, language: Language): number {
  return Math.round(similarity(a, b, language) * 100);
}

/**
 * Removes comments (and Python docstrings) while preserving the remaining formatting.
 * Lines that held only a comment/docstring are dropped, lines with a trailing comment are
 * right-trimmed, runs of blank lines collapse to one, and leading/trailing blank lines are
 * removed. Keeps a single trailing newline if the input had one; uses the input's line ending.
 */
export function stripComments(code: string, language: Language): string {
  const eol = code.includes("\r\n") ? "\r\n" : "\n";
  const src = normalizeNewlines(code);
  const ranges =
    isPythonLanguage(language) ? analyzePython(src).removed : scanCpp(src).comments;
  ranges.sort((x, y) => x.start - y.start);

  const lines: { text: string; touched: boolean }[] = [];
  let buf = "";
  let touched = false;
  const append = (text: string) => {
    const parts = text.split("\n");
    buf += parts[0];
    for (let k = 1; k < parts.length; k++) {
      lines.push({ text: buf, touched });
      buf = parts[k];
      touched = false;
    }
  };

  let pos = 0;
  for (const range of ranges) {
    if (range.start < pos) continue;
    append(src.slice(pos, range.start));
    touched = true;
    // Keep `a/**/b` as two tokens rather than gluing them into `ab`.
    const before = buf.charAt(buf.length - 1);
    const after = src.charAt(range.end);
    if (before && after && !/\s/.test(before) && !/\s/.test(after)) buf += " ";
    pos = range.end;
    // `a; /* x */ b;` → `a; b;` (don't leave a double gap where an inline comment was).
    if (before === " " || before === "\t") {
      while (src.charAt(pos) === " " || src.charAt(pos) === "\t") pos++;
    }
  }
  append(src.slice(pos));
  lines.push({ text: buf, touched });

  const out: string[] = [];
  let lastBlank = false;
  for (const line of lines) {
    if (line.touched) {
      const text = line.text.replace(/\s+$/, "");
      if (text === "") continue;
      out.push(text);
      lastBlank = false;
    } else if (line.text.trim() === "") {
      if (out.length === 0 || lastBlank) continue;
      out.push("");
      lastBlank = true;
    } else {
      out.push(line.text);
      lastBlank = false;
    }
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  if (out.length === 0) return "";
  return out.join(eol) + (/[\r\n]$/.test(code) ? eol : "");
}
