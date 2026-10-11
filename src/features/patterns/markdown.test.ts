import { describe, it, expect } from "vitest";

import { isSafeUrl, parseMarkdown, type MdBlock, type MdInline } from "./markdown";

function inlines(source: string): MdInline[] {
  const blocks = parseMarkdown(source);
  expect(blocks).toHaveLength(1);
  const [block] = blocks;
  if (block.type !== "paragraph") throw new Error(`expected paragraph, got ${block.type}`);
  return block.children;
}

const text = (value: string): MdInline => ({ type: "text", value });

function collectTypes(nodes: Array<MdBlock | MdInline>): string[] {
  const types: string[] = [];
  for (const node of nodes) {
    types.push(node.type);
    if ("children" in node) collectTypes(node.children).forEach((t) => types.push(t));
    if ("items" in node) node.items.forEach((item) => types.push(...collectTypes(item)));
  }
  return types;
}

describe("parseMarkdown blocks", () => {
  it("returns [] for empty or blank input", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown("   \n\n  \t")).toEqual([]);
  });

  it("joins consecutive lines into paragraphs and splits on blank lines", () => {
    expect(parseMarkdown("first line\nsecond line\n\nnext para")).toEqual([
      { type: "paragraph", children: [text("first line second line")] },
      { type: "paragraph", children: [text("next para")] },
    ]);
  });

  it("parses headings with levels and ignores closing hashes", () => {
    expect(parseMarkdown("# One\n## Two ##\n###### Six\n#nospace")).toEqual([
      { type: "heading", level: 1, children: [text("One")] },
      { type: "heading", level: 2, children: [text("Two")] },
      { type: "heading", level: 6, children: [text("Six")] },
      { type: "paragraph", children: [text("#nospace")] },
    ]);
  });

  it("parses unordered lists with all markers and continuation lines", () => {
    expect(parseMarkdown("- one\n* two\n  continued\n+ three")).toEqual([
      {
        type: "list",
        ordered: false,
        items: [[text("one")], [text("two continued")], [text("three")]],
      },
    ]);
  });

  it("parses ordered lists and keeps the start number", () => {
    expect(parseMarkdown("3. three\n4) four")).toEqual([
      { type: "list", ordered: true, start: 3, items: [[text("three")], [text("four")]] },
    ]);
  });

  it("lets a list interrupt a paragraph", () => {
    expect(parseMarkdown("Variants:\n- a\n- b\n\nAfter.")).toEqual([
      { type: "paragraph", children: [text("Variants:")] },
      { type: "list", ordered: false, items: [[text("a")], [text("b")]] },
      { type: "paragraph", children: [text("After.")] },
    ]);
  });

  it("keeps fenced code verbatim with its language", () => {
    const source = "```ts\nconst a = **b** * _c_;\n\n  <b>x</b>\n```\nafter";
    expect(parseMarkdown(source)).toEqual([
      { type: "codeBlock", lang: "ts", value: "const a = **b** * _c_;\n\n  <b>x</b>" },
      { type: "paragraph", children: [text("after")] },
    ]);
  });

  it("treats an unclosed fence as running to the end", () => {
    expect(parseMarkdown("```\n# not a heading")).toEqual([
      { type: "codeBlock", lang: null, value: "# not a heading" },
    ]);
  });

  it("parses blockquotes and horizontal rules", () => {
    expect(parseMarkdown("> quoted **bold**\n> more\n\n---\n\ntext")).toEqual([
      {
        type: "blockquote",
        children: [
          {
            type: "paragraph",
            children: [text("quoted "), { type: "strong", children: [text("bold")] }, text(" more")],
          },
        ],
      },
      { type: "thematicBreak" },
      { type: "paragraph", children: [text("text")] },
    ]);
  });
});

describe("parseMarkdown inlines", () => {
  it("parses bold, italic and code", () => {
    expect(inlines("**b** __b2__ *i* _i2_ `c`")).toEqual([
      { type: "strong", children: [text("b")] },
      text(" "),
      { type: "strong", children: [text("b2")] },
      text(" "),
      { type: "emphasis", children: [text("i")] },
      text(" "),
      { type: "emphasis", children: [text("i2")] },
      text(" "),
      { type: "inlineCode", value: "c" },
    ]);
  });

  it("does not parse markdown inside inline code", () => {
    expect(inlines("`**x** [a](b)`")).toEqual([{ type: "inlineCode", value: "**x** [a](b)" }]);
  });

  it("supports nesting inside bold", () => {
    expect(inlines("**use `map` and *care***")).toEqual([
      {
        type: "strong",
        children: [
          text("use "),
          { type: "inlineCode", value: "map" },
          text(" and "),
          { type: "emphasis", children: [text("care")] },
        ],
      },
    ]);
  });

  it("does not italicise snake_case words", () => {
    expect(inlines("call remove_duplicates_in_place and my_var_")).toEqual([
      text("call remove_duplicates_in_place and my_var_"),
    ]);
  });

  it("parses safe links", () => {
    expect(inlines("[docs](https://example.com) [home](/patterns) [top](#a) [m](mailto:x@y.z)")).toEqual([
      { type: "link", href: "https://example.com", children: [text("docs")] },
      text(" "),
      { type: "link", href: "/patterns", children: [text("home")] },
      text(" "),
      { type: "link", href: "#a", children: [text("top")] },
      text(" "),
      { type: "link", href: "mailto:x@y.z", children: [text("m")] },
    ]);
  });

  it("neutralises javascript: and other unsafe links", () => {
    for (const url of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x"]) {
      const nodes = inlines(`click [me](${url}) now`);
      expect(collectTypes(nodes)).not.toContain("link");
      expect(nodes).toEqual([text("click me now")]);
    }
    expect(collectTypes(inlines("[me](java\tscript:x)"))).not.toContain("link");
    expect(isSafeUrl("java\tscript:x")).toBe(false);
    expect(isSafeUrl(" javascript:alert(1)")).toBe(false);
    expect(isSafeUrl("vbscript:x")).toBe(false);
    expect(isSafeUrl("relative/path")).toBe(true);
  });

  it("keeps raw HTML as plain text", () => {
    expect(parseMarkdown("<script>alert(1)</script>")).toEqual([
      { type: "paragraph", children: [text("<script>alert(1)</script>")] },
    ]);
    expect(inlines('**<img src=x onerror="alert(1)">**')).toEqual([
      { type: "strong", children: [text('<img src=x onerror="alert(1)">')] },
    ]);
  });

  it("renders unclosed markers literally", () => {
    expect(inlines("**bold *it `code [link](x")).toEqual([text("**bold *it `code [link](x")]);
    expect(inlines("2 * 3 * 4")).toEqual([text("2 * 3 * 4")]);
    expect(inlines("[a](b")).toEqual([text("[a](b")]);
  });

  it("handles backslash escapes", () => {
    expect(inlines("\\*not italic\\* \\`x\\` a\\b")).toEqual([text("*not italic* `x` a\\b")]);
  });

  it("parses a realistic note", () => {
    const note =
      "Variants: **opposite ends** (pair sums, container with most water), **same direction / fast-slow** (remove duplicates in place, cycle detection on linked lists), and **k-sum** (fix one element, two-pointer the rest).";
    expect(inlines(note)).toEqual([
      text("Variants: "),
      { type: "strong", children: [text("opposite ends")] },
      text(" (pair sums, container with most water), "),
      { type: "strong", children: [text("same direction / fast-slow")] },
      text(" (remove duplicates in place, cycle detection on linked lists), and "),
      { type: "strong", children: [text("k-sum")] },
      text(" (fix one element, two-pointer the rest)."),
    ]);
  });

  it("never throws on pathological input", () => {
    const inputs = [
      ">".repeat(5000) + " deep",
      "*_".repeat(5000),
      "[".repeat(3000) + "](".repeat(3000),
      "`".repeat(1000),
      "**".repeat(2000),
      "\\",
    ];
    for (const input of inputs) {
      expect(() => parseMarkdown(input)).not.toThrow();
    }
  });
});
