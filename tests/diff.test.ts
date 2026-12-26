import { describe, expect, test } from "bun:test"
import {
  DiffRow,
  SplitDiffRow,
  pairSplitRows,
  parseDiff
} from "../src/core/diffParser.js"
import { tokenizeCode } from "../src/core/syntax.js"

const isLine = DiffRow.$is("Line")
const isFolded = DiffRow.$is("Folded")
const isPair = SplitDiffRow.$is("Pair")

describe("diffParser", () => {
  test("import folding preserves exact line numbers, line-4 comment, and commented import line", () => {
    const patch = [
      "@@ -1,5 +1,5 @@",
      " import { a } from './a.js'",
      "+import { b } from './b.js'",
      " import { c } from './c.js'",
      "-const x = 1",
      "+const x = 2",
      " export const y = x"
    ].join("\n")

    const parsed = parseDiff(patch, {
      hideImports: true,
      comments: [
        { line: 2, side: "new", text: "Keep this import visible" },
        { line: 4, side: "new", text: "Check value change" }
      ]
    })

    // Line 1 (import a) folded -> count 1
    // Line 2 (import b, has comment) NOT folded
    // Line 3 (import c) folded -> count 1
    // Line 4 (del const x = 1, add const x = 2) -> add has newLine === 4 and comment
    expect(parsed.foldedImportLines).toBe(2)

    const folded = parsed.rows.filter(isFolded)
    expect(folded).toHaveLength(2)
    expect(folded[0]?.count).toBe(1)
    expect(folded[1]?.count).toBe(1)

    const commentedImport = parsed.rows.find(
      (r) => isLine(r) && r.text === "import { b } from './b.js'"
    )
    expect(commentedImport !== undefined && isLine(commentedImport)).toBe(true)
    if (commentedImport !== undefined && isLine(commentedImport)) {
      expect(commentedImport.newLine).toBe(2)
      expect(commentedImport.comments).toHaveLength(1)
    }

    const line4Add = parsed.rows.find(
      (r) => isLine(r) && r.kind === "add" && r.text === "const x = 2"
    )
    expect(line4Add !== undefined && isLine(line4Add)).toBe(true)
    if (line4Add !== undefined && isLine(line4Add)) {
      expect(line4Add.newLine).toBe(4)
      expect(line4Add.comments?.[0]?.text).toBe("Check value change")
    }
  })

  test("hides imports, and keeps what only looks like one", () => {
    const shown = (...lines: ReadonlyArray<string>) =>
      parseDiff(
        ["@@ -0,0 +1,9 @@", ...lines.map((line) => `+${line}`)].join("\n"),
        { hideImports: true }
      )
        .rows.filter(isLine)
        .filter((row) => row.kind === "add")
        .map((row) => row.text)
    const kept = [
      "import.meta.hot?.accept()",
      "import('./boot.js').then((m) => m.start())",
      "use strict mode for all of this"
    ]
    expect(shown("import { a } from './a.js'", ...kept)).toEqual(kept)
    expect(
      shown(
        "import os.path",
        "import (",
        'import . "fmt"',
        "use std::collections::HashMap;",
        "use crate::net::{Client, Server};",
        "use std::io::*;",
        "use std::fmt::Result as FmtResult;",
        "use App\\Models\\User;",
        "use function App\\helper;"
      )
    ).toEqual([])
  })

  test("a comment without a line in the patch is handed back", () => {
    const patch = "@@ -10,1 +10,1 @@\n-a\n+b"
    const inside = { line: 10, side: "new", text: "Inside" } as const
    const outside = { line: 1, side: "new", text: "Outside" } as const
    const wholeFile = { side: "new", text: "Whole file" } as const
    const comments = [inside, outside, wholeFile]

    const parsed = parseDiff(patch, { comments })
    expect(
      parsed.rows.filter(isLine).flatMap((row) => row.comments ?? [])
    ).toEqual([inside])
    expect(parsed.unplacedComments).toEqual([outside, wholeFile])
    expect(parseDiff("", { comments }).unplacedComments).toEqual(comments)
  })

  test("preserves deleted SQL comment --- schema v1 with exact line numbers", () => {
    const patch = [
      "diff --git a/schema.sql b/schema.sql",
      "index 1111111..2222222 100644",
      "--- a/schema.sql",
      "+++ b/schema.sql",
      "@@ -1,3 +1,3 @@",
      "--- schema v1",
      "+-- schema v2",
      " CREATE TABLE users (id INT);",
      " SELECT 1;"
    ].join("\n")

    const parsed = parseDiff(patch)
    expect(parsed.deletions).toBe(1)
    expect(parsed.additions).toBe(1)

    const lines = parsed.rows.filter(isLine)
    const delRow = lines.find((r) => r.kind === "del")
    expect(delRow?.text).toBe("-- schema v1")
    expect(delRow?.oldLine).toBe(1)

    const addRow = lines.find((r) => r.kind === "add")
    expect(addRow?.text).toBe("-- schema v2")
    expect(addRow?.newLine).toBe(1)
  })

  test("resets inHunk on subsequent diff header in multi-file paste", () => {
    const patch = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -1,1 +1,1 @@",
      "-const a = 1",
      "+const a = 2",
      "diff --git a/b.ts b/b.ts",
      "index 123..456 100644",
      "--- a/b.ts",
      "+++ b/b.ts",
      "@@ -1,1 +1,1 @@",
      "-const b = 1",
      "+const b = 2"
    ].join("\n")

    const parsed = parseDiff(patch)
    expect(parsed.additions).toBe(2)
    expect(parsed.deletions).toBe(2)
    const texts = parsed.rows.filter(isLine).map((r) => r.text)
    expect(texts).not.toContain("index 123..456 100644")
    expect(texts).not.toContain("-- a/b.ts")
    expect(texts).not.toContain("++ b/b.ts")
  })

  test("detects real 3-line moved block and skips trivial brace shingles", () => {
    const patch = [
      "@@ -1,12 +1,12 @@",
      "-}",
      "-",
      "-}",
      "-function computeTotal(items: number[]) {",
      "-  const sum = items.reduce((a, b) => a + b, 0)",
      "-  return sum * 1.25",
      "-}",
      " const mid = true",
      "+}",
      "+",
      "+}",
      "+function computeTotal(items: number[]) {",
      "+  const sum = items.reduce((a, b) => a + b, 0)",
      "+  return sum * 1.25",
      "+}"
    ].join("\n")

    const parsed = parseDiff(patch)
    const lines = parsed.rows.filter(isLine)

    // Trivial brace-only lines must NOT be marked moved
    const firstDelBrace = lines.find((r) => r.kind === "del" && r.oldLine === 1)
    expect(firstDelBrace?.moved).toBeUndefined()

    // Real 3+ line moved function lines MUST be marked moved
    const movedDel = lines.find(
      (r) =>
        r.kind === "del" &&
        r.text === "function computeTotal(items: number[]) {"
    )
    const movedAdd = lines.find(
      (r) =>
        r.kind === "add" &&
        r.text === "function computeTotal(items: number[]) {"
    )
    expect(movedDel?.moved).toBe(true)
    expect(movedAdd?.moved).toBe(true)
    expect(parsed.movedCount).toBeGreaterThanOrEqual(6)
  })

  test("1,400-line diff completes O(N) shingle detection in under 300 ms", () => {
    const lines: Array<string> = ["@@ -1,700 +1,700 @@"]
    for (let i = 0; i < 700; i += 1) {
      lines.push(`-const oldValue_${i} = computeMetric(${i})`)
    }
    for (let i = 0; i < 700; i += 1) {
      lines.push(`+const oldValue_${i} = computeMetric(${i})`)
    }
    const patch = lines.join("\n")

    const start = performance.now()
    const parsed = parseDiff(patch)
    const elapsed = performance.now() - start

    expect(elapsed).toBeLessThan(300)
    expect(parsed.additions).toBe(700)
    expect(parsed.deletions).toBe(700)
    expect(parsed.movedCount).toBe(1400)
  })

  test("pairSplitRows aligns del/add blocks with empty padding", () => {
    const patch = [
      "@@ -1,3 +1,4 @@",
      " const keep = 1",
      "-const oldOne = 2",
      "+const newOne = 2",
      "+const extra = 3",
      " const tail = 4"
    ].join("\n")

    const parsed = parseDiff(patch)
    const split = pairSplitRows(parsed.rows)

    expect(split[0]?._tag).toBe("Hunk")
    expect(split[1]?._tag).toBe("Pair")
    expect(split[2]?._tag).toBe("Pair")
    expect(split[3]?._tag).toBe("Pair")

    const row2 = split[2]
    if (row2 !== undefined && isPair(row2)) {
      expect(row2.left.kind).toBe("del")
      expect(row2.right.kind).toBe("add")
    }
    const row3 = split[3]
    if (row3 !== undefined && isPair(row3)) {
      expect(row3.left.kind).toBe("empty")
      expect(row3.right.kind).toBe("add")
      expect(row3.right.text).toBe("const extra = 3")
    }
  })

  test.each([
    ["rs", "fn f<'a>(x: &'a str) {}", "str", []],
    [
      "rs",
      "let c = ['a', '\\n', '\\u{1F600}'];",
      "str",
      ["'a'", "'\\n'", "'\\u{1F600}'"]
    ],
    [
      "css",
      "a { background: url(https://x.test/a.png); color: red }",
      "com",
      []
    ],
    ["scss", "// why\na { color: red } // here", "com", ["// why", "// here"]],
    ["sh", "if [ $# -gt ${#name} ]; then echo a#b; fi", "com", []],
    ["sh", "# why\necho hi # here", "com", ["# why", "# here"]],
    ["html", '<a title="a > b" href="x">', "type", ["title", "href"]],
    ["html", "<p title=\"a>it's", "type", ["title"]]
  ] as const)("colours %s: %s", (lang, code, kind, texts) => {
    const tokens = tokenizeCode(code, lang)
    expect(tokens.map((t) => t.text).join("")).toBe(code)
    expect(tokens.filter((t) => t.kind === kind).map((t) => t.text)).toEqual([
      ...texts
    ])
  })

  test("syntax tokenizer preserves raw <img onerror=...> as plain text without HTML escaping", () => {
    const payload = `<img onerror="alert(1)" src=x>`
    const tsTokens = tokenizeCode(`const s = '${payload}'`, "ts")
    expect(tsTokens.map((t) => t.text).join("")).toBe(`const s = '${payload}'`)

    const htmlTokens = tokenizeCode(payload, "html")
    expect(htmlTokens.map((t) => t.text).join("")).toBe(payload)
    expect(htmlTokens.some((t) => t.text.includes("&lt;"))).toBe(false)

    const plainTokens = tokenizeCode(payload)
    expect(plainTokens).toEqual([{ kind: "plain", text: payload }])
  })
})
