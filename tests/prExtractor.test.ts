import { describe, expect, test } from "bun:test"
import {
  classifyFile,
  extractFileGraph,
  parseUnifiedDiffByFile,
  unquoteGitPath
} from "../src/core/prExtractor.js"

describe("prExtractor", () => {
  test("unquoteGitPath decodes octal UTF-8 sequences and C-escapes", () => {
    expect(unquoteGitPath('"\\303\\251.py"')).toBe("é.py")
    expect(unquoteGitPath('"q\\"x.py"')).toBe('q"x.py')
    expect(unquoteGitPath("plain/path.ts")).toBe("plain/path.ts")
  })

  test("parseUnifiedDiffByFile handles quoted UTF-8, escaped quotes, paths with ' b/', pure renames, and SQL --- deletions", () => {
    const diff = [
      'diff --git "a/\\303\\251.py" "b/\\303\\251.py"',
      "index 111..222 100644",
      '--- "a/\\303\\251.py"',
      '+++ "b/\\303\\251.py"',
      "@@ -1,1 +1,1 @@",
      "-x = 1",
      "+x = 2",
      'diff --git "a/q\\"x.py" "b/q\\"x.py"',
      "new file mode 100644",
      "--- /dev/null",
      '+++ "b/q\\"x.py"',
      "@@ -0,0 +1,1 @@",
      "+print('hi')",
      "diff --git a/my b/c.py b/my b/c.py",
      "index 333..444 100644",
      "--- a/my b/c.py",
      "+++ b/my b/c.py",
      "@@ -1,1 +1,1 @@",
      "-a = 1",
      "+a = 2",
      "diff --git a/old_name.ts b/new_name.ts",
      "similarity index 100%",
      "rename from old_name.ts",
      "rename to new_name.ts",
      "diff --git a/migrations/001.sql b/migrations/001.sql",
      "index 555..666 100644",
      "--- a/migrations/001.sql",
      "+++ b/migrations/001.sql",
      "@@ -1,2 +1,2 @@",
      "--- old comment",
      "+-- new comment",
      " SELECT 1;"
    ].join("\n")

    const files = parseUnifiedDiffByFile(diff)
    expect(files).toHaveLength(5)

    expect(files[0]?.filename).toBe("é.py")
    expect(files[0]?.additions).toBe(1)
    expect(files[0]?.deletions).toBe(1)

    expect(files[1]?.filename).toBe('q"x.py')
    expect(files[1]?.status).toBe("added")
    expect(files[1]?.additions).toBe(1)

    expect(files[2]?.filename).toBe("my b/c.py")
    expect(files[2]?.additions).toBe(1)
    expect(files[2]?.deletions).toBe(1)

    expect(files[3]?.filename).toBe("new_name.ts")
    expect(files[3]?.oldFilename).toBe("old_name.ts")
    expect(files[3]?.status).toBe("renamed")
    expect(files[3]?.patch).toBe("")
    expect(files[3]?.additions).toBe(0)
    expect(files[3]?.deletions).toBe(0)

    expect(files[4]?.filename).toBe("migrations/001.sql")
    expect(files[4]?.deletions).toBe(1)
    expect(files[4]?.additions).toBe(1)
    expect(files[4]?.patch.startsWith("@@")).toBe(true)
  })

  test.each([
    ["a new mode", ["old mode 100644", "new mode 100755"]],
    [
      "binary content",
      [
        "index 333..444 100644",
        "Binary files a/my b/c.py and b/my b/c.py differ"
      ]
    ]
  ])("a file with only %s keeps its whole path", (_, lines) => {
    const diff = ["diff --git a/my b/c.py b/my b/c.py", ...lines].join("\n")
    expect(parseUnifiedDiffByFile(diff)[0]?.filename).toBe("my b/c.py")
  })

  test("extractFileGraph resolves Python relative imports and ignores deleted imports", () => {
    const graph = extractFileGraph([
      {
        filename: "pkg/sub/app.py",
        patch: [
          "@@ -1,4 +1,4 @@",
          "-from .legacy import old_helper",
          "+from .utils import helper",
          "+from . import models",
          "+from ..utils import root_helper"
        ].join("\n")
      },
      { filename: "pkg/sub/utils.py", patch: "" },
      { filename: "pkg/sub/models.py", patch: "" },
      { filename: "pkg/sub/legacy.py", patch: "" },
      { filename: "pkg/utils.py", patch: "" }
    ])

    const targets = graph.edges
      .filter((e) => e.from === "pkg/sub/app.py")
      .map((e) => e.to)
      .sort()

    expect(targets).toEqual([
      "pkg/sub/models.py",
      "pkg/sub/utils.py",
      "pkg/utils.py"
    ])
    expect(targets).not.toContain("pkg/sub/legacy.py")
  })

  test("extractFileGraph resolves multi-line TypeScript and parenthesized Python imports", () => {
    const graph = extractFileGraph([
      {
        filename: "src/blocks.ts",
        patch: [
          "@@ -1,4 +1,5 @@",
          "+import {",
          "+  BadgeSchema,",
          "+  ToneSchema",
          '+} from "./common.js"'
        ].join("\n")
      },
      { filename: "src/common.ts", patch: "@@ -1 +1 @@\n+export const x = 1" },
      {
        filename: "pkg/app.py",
        patch: "@@ -1 +1,2 @@\n+from . import (models, views)\n"
      },
      { filename: "pkg/models.py", patch: "@@ -1 +1 @@\n+x = 1" },
      { filename: "pkg/views.py", patch: "@@ -1 +1 @@\n+y = 2" }
    ])

    const pairs = graph.edges.map((e) => `${e.from}->${e.to}`).sort()
    expect(pairs).toEqual([
      "pkg/app.py->pkg/models.py",
      "pkg/app.py->pkg/views.py",
      "src/blocks.ts->src/common.ts"
    ])
  })

  test("extractFileGraph ignores comments after exports and stays linear on 20,000-line files", () => {
    const commentGraph = extractFileGraph([
      {
        filename: "src/a.ts",
        patch: "@@ -1 +1,2 @@\n+export const a = 1\n+// copied from './b.js'"
      },
      { filename: "src/b.ts", patch: "@@ -1 +1 @@\n+export const b = 2" }
    ])
    expect(commentGraph.edges).toEqual([])

    const bigLines = ["@@ -0,0 +1,20000 @@"]
    for (let i = 0; i < 20_000; i += 1) {
      bigLines.push(`+export const k_${String(i)} = ${String(i)}`)
    }
    const t0 = performance.now()
    const bigGraph = extractFileGraph([
      { filename: "src/gen.ts", patch: bigLines.join("\n") },
      { filename: "src/other.ts", patch: "@@ -1 +1 @@\n+export const y = 1" }
    ])
    const elapsedMs = performance.now() - t0
    expect(bigGraph.edges).toEqual([])
    expect(elapsedMs).toBeLessThan(500)
  })

  test("classifyFile categorizes core, tests, and mechanical files", () => {
    expect(classifyFile("src/core/expr.ts")).toBe("core")
    expect(classifyFile("tests/expr.test.ts")).toBe("tests")
    expect(classifyFile("pkg/test_auth.py")).toBe("tests")
    expect(classifyFile("bun.lock")).toBe("mechanical")
    expect(classifyFile("README.md")).toBe("mechanical")
  })
})
