import Link from "next/link";

import { cn } from "@/lib/utils";

/*
 * Tiny, safe markdown renderer for short, trusted-but-untrusted-format notes
 * (e.g. `patterns.notes_md`). The source is parsed into a small AST and turned
 * into React elements, so no input can ever inject raw HTML: `<script>` is just
 * text, and links are restricted to http(s)/mailto/relative URLs.
 */

export type MdInline =
  | { type: "text"; value: string }
  | { type: "strong"; children: MdInline[] }
  | { type: "emphasis"; children: MdInline[] }
  | { type: "inlineCode"; value: string }
  | { type: "link"; href: string; children: MdInline[] };

export type MdBlock =
  | { type: "paragraph"; children: MdInline[] }
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; children: MdInline[] }
  | { type: "list"; ordered: false; items: MdInline[][] }
  | { type: "list"; ordered: true; start: number; items: MdInline[][] }
  | { type: "codeBlock"; lang: string | null; value: string }
  | { type: "blockquote"; children: MdBlock[] }
  | { type: "thematicBreak" };

// ---------------------------------------------------------------------------
// Inline parsing
// ---------------------------------------------------------------------------

const MAX_INLINE_DEPTH = 12;
const MAX_BLOCK_DEPTH = 6;
const ESCAPABLE = /[!-/:-@[-`{-~]/; // ASCII punctuation
const WORD_CHAR = /[\p{L}\p{N}]/u;
const WHITESPACE = /\s/;

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR.test(ch);
}

function isWhitespace(ch: string | undefined): boolean {
  return ch === undefined || WHITESPACE.test(ch);
}

function runLength(s: string, i: number, ch: string): number {
  let n = 0;
  while (s[i + n] === ch) n++;
  return n;
}

/** If a code span opens at `i`, returns its content and end index (exclusive). */
function matchCodeSpan(s: string, i: number): { value: string; end: number } | null {
  const n = runLength(s, i, "`");
  let j = i + n;
  while (j < s.length) {
    const k = s.indexOf("`", j);
    if (k === -1) return null;
    const m = runLength(s, k, "`");
    if (m === n) {
      let value = s.slice(i + n, k);
      if (value.length > 1 && value.startsWith(" ") && value.endsWith(" ") && value.trim() !== "") {
        value = value.slice(1, -1);
      }
      return { value, end: k + m };
    }
    j = k + m;
  }
  return null;
}

/** Index just past the token starting at `j` that closing-delimiter searches should skip. */
function skipToken(s: string, j: number): number {
  if (s[j] === "\\" && j + 1 < s.length) return j + 2;
  if (s[j] === "`") {
    const code = matchCodeSpan(s, j);
    return code ? code.end : j + runLength(s, j, "`");
  }
  return j + 1;
}

/** Finds a valid closing delimiter (`ch` repeated `n` times) for an opener ending at `from`. */
function findCloser(s: string, from: number, ch: string, n: number): number {
  let j = from + 1; // content must be non-empty
  while (j < s.length) {
    if (s[j] === ch) {
      const run = runLength(s, j, ch);
      // A run of 3+ can close an inner and outer delimiter at once (`**a *b***`).
      const valid =
        (run === n || run >= 3) &&
        !isWhitespace(s[j - 1]) &&
        (ch !== "_" || !isWordChar(s[j + run]));
      if (valid) return j + run - n;
      j += run;
      continue;
    }
    j = skipToken(s, j);
  }
  return -1;
}

/** Matches `[label](url "optional title")` at `i`. */
function matchLink(s: string, i: number): { label: string; url: string; end: number } | null {
  let depth = 0;
  let j = i;
  let labelEnd = -1;
  while (j < s.length) {
    const ch = s[j];
    if (ch === "\\" || ch === "`") {
      j = skipToken(s, j);
      continue;
    }
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        labelEnd = j;
        break;
      }
    }
    j++;
  }
  if (labelEnd === -1 || s[labelEnd + 1] !== "(") return null;

  let parens = 0;
  let k = labelEnd + 1;
  let urlEnd = -1;
  while (k < s.length) {
    const ch = s[k];
    if (ch === "\\") {
      k += 2;
      continue;
    }
    if (ch === "(") parens++;
    else if (ch === ")") {
      parens--;
      if (parens === 0) {
        urlEnd = k;
        break;
      }
    }
    k++;
  }
  if (urlEnd === -1) return null;

  const target = s.slice(labelEnd + 2, urlEnd).trim();
  const m = /^(\S+)(?:\s+"[^"]*")?$/.exec(target);
  if (!m) return null;
  const url = m[1].replace(/\\([!-/:-@[-`{-~])/g, "$1");
  return { label: s.slice(i + 1, labelEnd), url, end: urlEnd + 1 };
}

/** Only http(s), mailto and scheme-less (relative, `/`, `#`, `?`) URLs are allowed. */
export function isSafeUrl(url: string): boolean {
  // Browsers ignore whitespace/control chars inside schemes (`java\tscript:`).
  const compact = url.replace(/[\u0000- \u007f]/g, "");
  if (compact === "") return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact);
  if (!scheme) return true;
  return ["http", "https", "mailto"].includes(scheme[1].toLowerCase());
}

function pushText(out: MdInline[], value: string) {
  if (value === "") return;
  const last = out[out.length - 1];
  if (last && last.type === "text") last.value += value;
  else out.push({ type: "text", value });
}

function parseInline(s: string, depth: number, allowLinks: boolean): MdInline[] {
  const out: MdInline[] = [];
  if (depth > MAX_INLINE_DEPTH) {
    pushText(out, s);
    return out;
  }

  let i = 0;
  while (i < s.length) {
    const ch = s[i];

    if (ch === "\\") {
      const next = s[i + 1];
      if (next !== undefined && ESCAPABLE.test(next)) {
        pushText(out, next);
        i += 2;
      } else {
        pushText(out, ch);
        i++;
      }
      continue;
    }

    if (ch === "`") {
      const code = matchCodeSpan(s, i);
      if (code) {
        out.push({ type: "inlineCode", value: code.value });
        i = code.end;
      } else {
        const n = runLength(s, i, "`");
        pushText(out, s.slice(i, i + n));
        i += n;
      }
      continue;
    }

    if (ch === "[" && allowLinks) {
      const link = matchLink(s, i);
      if (link) {
        const children = parseInline(link.label, depth + 1, false);
        if (isSafeUrl(link.url)) out.push({ type: "link", href: link.url.trim(), children });
        else for (const child of children) {
          if (child.type === "text") pushText(out, child.value);
          else out.push(child);
        }
        i = link.end;
        continue;
      }
    }

    if (ch === "*" || ch === "_") {
      const run = runLength(s, i, ch);
      const n = run >= 2 ? 2 : 1;
      const canOpen =
        !isWhitespace(s[i + run]) && (ch !== "_" || !isWordChar(s[i - 1]));
      if (canOpen) {
        const close = findCloser(s, i + n - 1, ch, n);
        if (close !== -1) {
          const children = parseInline(s.slice(i + n, close), depth + 1, allowLinks);
          out.push(n === 2 ? { type: "strong", children } : { type: "emphasis", children });
          i = close + n;
          continue;
        }
      }
      pushText(out, s.slice(i, i + run));
      i += run;
      continue;
    }

    pushText(out, ch);
    i++;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Block parsing
// ---------------------------------------------------------------------------

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const HR_RE = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const QUOTE_RE = /^ {0,3}> ?/;
const BULLET_RE = /^ {0,3}[-*+][ \t]+(\S.*)$/;
const ORDERED_RE = /^ {0,3}(\d{1,9})[.)][ \t]+(\S.*)$/;
const BLANK_RE = /^\s*$/;
const INDENTED_RE = /^[ \t]+\S/;

function startsBlock(line: string, depth: number): boolean {
  if (FENCE_RE.test(line) || HR_RE.test(line) || HEADING_RE.test(line)) return true;
  if (depth < MAX_BLOCK_DEPTH && QUOTE_RE.test(line)) return true;
  if (BULLET_RE.test(line)) return true;
  const ordered = ORDERED_RE.exec(line);
  return ordered !== null && Number(ordered[1]) === 1;
}

function parseBlocks(lines: string[], depth: number): MdBlock[] {
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (BLANK_RE.test(line)) {
      i++;
      continue;
    }

    const fence = FENCE_RE.exec(line);
    if (fence) {
      const marker = fence[1];
      const closeRe = new RegExp(`^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
      const body: string[] = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      i++; // closing fence (or past the end if unclosed)
      blocks.push({ type: "codeBlock", lang: fence[2] || null, value: body.join("\n") });
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: "thematicBreak" });
      i++;
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      const text = (heading[2] ?? "").replace(/(?:^|[ \t]+)#+$/, "").trim();
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        children: parseInline(text, 0, true),
      });
      i++;
      continue;
    }

    if (depth < MAX_BLOCK_DEPTH && QUOTE_RE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) {
        inner.push(lines[i].replace(QUOTE_RE, ""));
        i++;
      }
      blocks.push({ type: "blockquote", children: parseBlocks(inner, depth + 1) });
      continue;
    }

    const bullet = BULLET_RE.exec(line);
    const ordered = bullet ? null : ORDERED_RE.exec(line);
    if (bullet || ordered) {
      const itemRe = bullet ? BULLET_RE : ORDERED_RE;
      const texts: string[] = [];
      while (i < lines.length) {
        const current = lines[i];
        const item = itemRe.exec(current);
        if (item) {
          texts.push((bullet ? item[1] : item[2]).trim());
          i++;
          continue;
        }
        if (!BLANK_RE.test(current) && INDENTED_RE.test(current) && texts.length > 0) {
          texts[texts.length - 1] += ` ${current.trim()}`;
          i++;
          continue;
        }
        if (BLANK_RE.test(current)) {
          let k = i;
          while (k < lines.length && BLANK_RE.test(lines[k])) k++;
          if (k < lines.length && (itemRe.test(lines[k]) || INDENTED_RE.test(lines[k]))) {
            i = k;
            continue;
          }
        }
        break;
      }
      const items = texts.map((text) => parseInline(text, 0, true));
      blocks.push(
        ordered
          ? { type: "list", ordered: true, start: Number(ordered[1]), items }
          : { type: "list", ordered: false, items },
      );
      continue;
    }

    const para: string[] = [line.trim()];
    i++;
    while (i < lines.length && !BLANK_RE.test(lines[i]) && !startsBlock(lines[i], depth)) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "paragraph", children: parseInline(para.join(" "), 0, true) });
  }

  return blocks;
}

/** Parses a markdown subset into an AST. Pure and never throws. */
export function parseMarkdown(source: string): MdBlock[] {
  if (typeof source !== "string" || source.trim() === "") return [];
  try {
    return parseBlocks(source.split(/\r\n?|\n/), 0);
  } catch {
    return [{ type: "paragraph", children: [{ type: "text", value: source }] }];
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

const linkClass = "text-primary underline underline-offset-4";

function renderInlines(nodes: MdInline[]): React.ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.type) {
      case "text":
        return node.value;
      case "strong":
        return (
          <strong key={i} className="font-semibold">
            {renderInlines(node.children)}
          </strong>
        );
      case "emphasis":
        return <em key={i}>{renderInlines(node.children)}</em>;
      case "inlineCode":
        return (
          <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
            {node.value}
          </code>
        );
      case "link": {
        const children = renderInlines(node.children);
        if (/^(?:https?:)?\/\//i.test(node.href)) {
          return (
            <a
              key={i}
              href={node.href}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              {children}
            </a>
          );
        }
        if (/^mailto:/i.test(node.href)) {
          return (
            <a key={i} href={node.href} className={linkClass}>
              {children}
            </a>
          );
        }
        return (
          <Link key={i} href={node.href} className={linkClass}>
            {children}
          </Link>
        );
      }
    }
  });
}

const headingClass = {
  h3: "text-base font-semibold",
  h4: "text-sm font-semibold",
  h5: "text-sm font-semibold text-muted-foreground",
} as const;

function renderBlocks(blocks: MdBlock[]): React.ReactNode[] {
  return blocks.map((block, i) => {
    switch (block.type) {
      case "paragraph":
        return (
          <p key={i} className="leading-relaxed">
            {renderInlines(block.children)}
          </p>
        );
      case "heading": {
        const Tag = block.level === 1 ? "h3" : block.level === 2 ? "h4" : "h5";
        return (
          <Tag key={i} className={headingClass[Tag]}>
            {renderInlines(block.children)}
          </Tag>
        );
      }
      case "list": {
        const items = block.items.map((item, j) => (
          <li key={j} className="leading-relaxed">
            {renderInlines(item)}
          </li>
        ));
        return block.ordered ? (
          <ol
            key={i}
            start={block.start !== 1 ? block.start : undefined}
            className="list-decimal space-y-1 pl-5"
          >
            {items}
          </ol>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {items}
          </ul>
        );
      }
      case "codeBlock":
        return (
          <pre
            key={i}
            className="max-w-full overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-sm"
          >
            <code data-language={block.lang ?? undefined}>{block.value}</code>
          </pre>
        );
      case "blockquote":
        return (
          <blockquote key={i} className="space-y-3 border-l-2 pl-3 text-muted-foreground">
            {renderBlocks(block.children)}
          </blockquote>
        );
      case "thematicBreak":
        return <hr key={i} className="border-border" />;
    }
  });
}

/** Renders a short markdown note as semantic, Tailwind-styled HTML. Server-safe. */
export function Markdown({ source, className }: { source: string; className?: string }) {
  return (
    <div className={cn("min-w-0 space-y-3 break-words", className)}>
      {renderBlocks(parseMarkdown(source))}
    </div>
  );
}
