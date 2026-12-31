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
    expect(unquoteGitPath('"')).toBe('"')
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

  /** The arrows from the first file, when its patch adds these lines beside the other files. */
  const arrows = (
    filename: string,
    code: ReadonlyArray<string>,
    others: ReadonlyArray<string>
  ): ReadonlyArray<string> =>
    extractFileGraph([
      {
        filename,
        patch: ["@@ -0,0 +1 @@", ...code.map((line) => `+${line}`)].join("\n")
      },
      ...others.map((other) => ({ filename: other, patch: "" }))
    ])
      .edges.map((edge) => edge.to)
      .sort()

  const protos = ["src/net/proto.rs", "src/proto.rs"]

  test.each<
    [string, string, Array<string>, ReadonlyArray<string>, Array<string>]
  >([
    [
      "super is the parent module",
      "src/net/client.rs",
      ["use super::proto::Frame;"],
      protos,
      ["src/net/proto.rs"]
    ],
    [
      "a module declares its children in its own folder",
      "src/net.rs",
      ["mod proto;"],
      protos,
      ["src/net/proto.rs"]
    ],
    [
      "mod.rs stands for its folder",
      "src/net/mod.rs",
      ["pub(crate) mod proto;", "use super::proto::Frame;"],
      protos,
      ["src/net/proto.rs", "src/proto.rs"]
    ],
    [
      "self is the module of the file",
      "src/net.rs",
      ["use self::proto::Frame;"],
      protos,
      ["src/net/proto.rs"]
    ],
    [
      "super can repeat",
      "src/net/client/tcp.rs",
      ["use super::super::proto::Frame;"],
      protos,
      ["src/net/proto.rs"]
    ],
    [
      "super in an inline module is the file itself",
      "src/net.rs",
      ["mod tests {", "    use super::proto::Frame;", "}"],
      protos,
      ["src/net/proto.rs"]
    ],
    [
      "an inline module ends at its brace",
      "src/net/client.rs",
      ["mod tests {", "    use super::*;", "}", "use super::proto::Frame;"],
      protos,
      ["src/net/proto.rs"]
    ],
    [
      "crate is the src folder of a workspace crate",
      "crates/app/src/main.rs",
      ["use crate::config::Load;"],
      ["crates/app/src/config.rs", "src/config.rs"],
      ["crates/app/src/config.rs"]
    ],
    [
      "crate is found from a nested module",
      "crates/app/src/net/client.rs",
      ["use crate::config::Load;"],
      ["crates/app/src/config.rs", "config.rs"],
      ["crates/app/src/config.rs"]
    ],
    [
      "a crate can lie in the root without src",
      "net/client.rs",
      ["use crate::config::Load;", "use super::proto::Frame;"],
      ["config.rs", "net/proto.rs", "proto.rs"],
      ["config.rs", "net/proto.rs"]
    ],
    [
      "the main.rs of a crate marks its folder",
      "tools/app/net/client.rs",
      ["use crate::config::Load;"],
      ["tools/app/main.rs", "tools/app/config.rs", "config.rs"],
      ["tools/app/config.rs"]
    ],
    [
      "a test file is a crate of its own",
      "crates/app/tests/http.rs",
      ["use crate::common::start;"],
      ["crates/app/tests/common/mod.rs", "common.rs"],
      ["crates/app/tests/common/mod.rs"]
    ],
    [
      "a test file declares the modules beside it",
      "crates/app/tests/http.rs",
      ["mod common;"],
      ["crates/app/tests/common/mod.rs", "common.rs"],
      ["crates/app/tests/common/mod.rs"]
    ],
    [
      "a module of the tests finds their crate",
      "crates/app/tests/http/client.rs",
      ["use crate::common::start;"],
      ["crates/app/tests/common/mod.rs", "common.rs"],
      ["crates/app/tests/common/mod.rs"]
    ],
    [
      "a program in src/bin is a crate of its own",
      "src/bin/tool/args.rs",
      ["use crate::config::Load;"],
      ["src/bin/tool/config.rs", "src/config.rs", "src/main.rs"],
      ["src/bin/tool/config.rs"]
    ],
    [
      "a comment imports nothing",
      "src/main.rs",
      ["/*", "mod proto;", "*/"],
      protos,
      []
    ]
  ])("Rust: %s", (_, file, code, others, expected) => {
    expect(arrows(file, code, others)).toEqual(expected)
  })

  test("Rust: the heading of a hunk opens an inline module only for that hunk", () => {
    const graph = extractFileGraph([
      {
        filename: "src/net/client.rs",
        patch: [
          "@@ -40,2 +40,3 @@ mod tests {",
          "+    use super::proto::Frame;",
          "@@ -80,2 +80,3 @@",
          "+    use super::codec::Codec;"
        ].join("\n")
      },
      { filename: "src/net/proto.rs", patch: "" },
      { filename: "src/net/client/proto.rs", patch: "" },
      { filename: "src/net/codec.rs", patch: "" }
    ])
    expect(graph.edges.map((edge) => edge.to)).toEqual([
      "src/net/client/proto.rs",
      "src/net/codec.rs"
    ])
  })

  const goFiles = ["errors/errors.go", "http/server.go"]

  test.each<
    [string, Array<string>, ReadonlyArray<string>, ReadonlyArray<string>]
  >([
    [
      "the standard library has no arrow",
      ['import "net/http"', 'import "errors"'],
      goFiles,
      []
    ],
    [
      "a folder of the module can share a name with the standard library",
      ["import (", '\t"example.com/myapp/errors"', ")"],
      goFiles,
      ["errors/errors.go"]
    ],
    [
      "a module name needs no dot",
      ['import "myapp/http"'],
      goFiles,
      ["http/server.go"]
    ],
    [
      "another module has no arrow",
      ['import "github.com/other/router"'],
      goFiles,
      []
    ],
    [
      "the longest folder wins",
      ['import "example.com/myapp/net/http"'],
      ["http/server.go", "net/http/client.go", "net/http/server.go"],
      ["net/http/client.go", "net/http/server.go"]
    ],
    [
      "a comment imports nothing",
      ["import (", '\t// "example.com/myapp/errors"', ")"],
      goFiles,
      []
    ]
  ])("Go: %s", (_, code, others, expected) => {
    expect(arrows("cmd/main.go", code, others)).toEqual([...expected])
  })

  test.each<
    [string, Array<string>, ReadonlyArray<string>, ReadonlyArray<string>]
  >([
    [
      "a name can be a module of the package",
      ["from app import models"],
      ["app/models.py"],
      ["app/models.py"]
    ],
    [
      "the package can be relative",
      ["from .db import models as m, views  # both"],
      ["app/db/models.py", "app/db/views.py"],
      ["app/db/models.py", "app/db/views.py"]
    ],
    [
      "the names can stand on several lines",
      ["from app.db import (", "    models,  # first", "    views,", ")"],
      ["app/db/models.py", "app/db/views.py"],
      ["app/db/models.py", "app/db/views.py"]
    ],
    [
      "a name that the package defines leads to the package",
      ["from app.db import connect"],
      ["app/db/__init__.py", "app/db/models.py"],
      ["app/db/__init__.py"]
    ],
    [
      "the arrow to the package stays beside the one to the name",
      ["from .db import models"],
      ["app/db/__init__.py", "app/db/models.py"],
      ["app/db/__init__.py", "app/db/models.py"]
    ],
    [
      "a name from a module file leads to that file",
      ["from app.db import models"],
      ["app/db.py", "app/db/models.py"],
      ["app/db.py"]
    ],
    [
      "import takes several modules",
      ["import app.models as m, app.views"],
      ["app/models.py", "app/views.py"],
      ["app/models.py", "app/views.py"]
    ]
  ])("Python: %s", (_, code, others, expected) => {
    expect(arrows("app/main.py", code, others)).toEqual([...expected])
  })

  test.each<[string, Array<string>, ReadonlyArray<string>]>([
    ["a line comment", ["// import { b } from './b.js'"], []],
    ["a block comment", ["/* import { b } from './b.js' */"], []],
    [
      "a block comment over several lines",
      ["/**", " * import { b } from './b.js'", " */", "import './c.js'"],
      ["src/c.ts"]
    ],
    [
      "a comment that began above the hunk",
      [" * import { b } from './b.js'", " */", "import './c.js'"],
      ["src/c.ts"]
    ],
    [
      "a comment with a URL that began above the hunk",
      [" * import './b.js'", " * from https://x.dev", " */"],
      []
    ],
    [
      "a comment that goes on below the hunk",
      ["import './c.js'", "/**", " * import { b } from './b.js'"],
      ["src/c.ts"]
    ],
    [
      "a comment between the names",
      ["import {", "  b, // it's the first", "} from './b.js'"],
      ["src/b.ts"]
    ],
    [
      "a URL in a string before an import",
      ["const u = 'https://x.dev'; const b = require('./b.js')"],
      ["src/b.ts"]
    ],
    [
      "a URL in a template before an import",
      ["const u = `https://x.dev`; const b = await import('./b.js')"],
      ["src/b.ts"]
    ],
    [
      "an escaped quote before a URL",
      [String.raw`const u = 'it\'s //x'; const b = require('./b.js')`],
      ["src/b.ts"]
    ],
    [
      "a glob in a string",
      ["const g = 'src/**'", "import './b.js'", "const h = '**/x'"],
      ["src/b.ts"]
    ],
    [
      "comment marks in a regular expression",
      [
        "import './c.js'",
        "const r = /[/*]a*/; const q = /https?:\\/\\//; const b = require('./b.js')"
      ],
      ["src/b.ts", "src/c.ts"]
    ]
  ])("TypeScript: %s", (_, code, expected) => {
    expect(arrows("src/a.ts", code, ["src/b.ts", "src/c.ts"])).toEqual([
      ...expected
    ])
  })

  test("a deleted import has no arrow, and a folder leads to its index", () => {
    const graph = extractFileGraph([
      {
        filename: "src/a.ts",
        patch: "@@ -1 +1 @@\n-import './b.js'\n+import './lib'"
      },
      { filename: "src/b.ts", patch: "" },
      { filename: "src/lib/index.ts", patch: "" },
      { filename: "docs/notes.xyz", patch: "@@ -0,0 +1 @@\n+import './b.js'" }
    ])
    expect(graph.edges.map((edge) => edge.to)).toEqual(["src/lib/index.ts"])
    expect(graph.nodes.map((node) => node.label)).toEqual([
      "a.ts",
      "b.ts",
      "index.ts",
      "notes.xyz"
    ])
  })

  test("a patch without hunk headings is read whole", () => {
    const graph = extractFileGraph([
      { filename: "src/a.ts", patch: "+import './b.js'" },
      { filename: "src/b.ts", patch: "" }
    ])
    expect(graph.edges).toHaveLength(1)
  })

  test("classifyFile categorizes core, tests, and mechanical files", () => {
    expect(classifyFile("src/core/expr.ts")).toBe("core")
    expect(classifyFile("tests/expr.test.ts")).toBe("tests")
    expect(classifyFile("pkg/test_auth.py")).toBe("tests")
    expect(classifyFile("bun.lock")).toBe("mechanical")
    expect(classifyFile("README.md")).toBe("mechanical")
  })
})
