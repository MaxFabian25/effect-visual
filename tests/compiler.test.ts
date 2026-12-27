import { describe, expect, test } from "bun:test"
import { mkdtemp, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import * as path from "node:path"
import { Effect } from "effect"
import { VISUAL_PRESETS } from "effect-ui-extra/presets"
import { auditThemeContrast, themeContrastPairs } from "effect-ui-extra/theme"
import { runCli } from "../src/cli/index.js"
import {
  compileVisualDocument,
  escapeHtml,
  safeJsonForScript
} from "../src/compiler/build.js"
import {
  auditRenderedFragmentA11y,
  checkStaticHtml
} from "../src/compiler/check.js"
import { computeGraphLayout } from "../src/core/graphLayout.js"
import { parsePrRef } from "../src/compiler/prLoader.js"
import { PanelBlockSchema } from "../src/schema/blocks.js"
import { ThemeStyleSchema } from "../src/schema/common.js"

const BASE_VALID_HTML = (
  bodyInner: string,
  extraStyle = "",
  bodyAttrs = 'data-mode="t3"'
): string => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Test</title>
  <style>
    :root { --ev-font-sans: 'Geist', system-ui, sans-serif; }
    html, body { margin: 0; background: transparent; }
    ${extraStyle}
  </style>
</head>
<body ${bodyAttrs}>
  <div id="ev-app">${bodyInner}</div>
</body>
</html>`

describe("safeJsonForScript and escapeHtml", () => {
  test("escapes script-closing tags, HTML comments, and line separators", () => {
    const payload = {
      xss: "</script><script>alert(1)</script>",
      comment: "<!-- hi -->",
      seps: "a\u2028b\u2029c"
    }
    const encoded = safeJsonForScript(payload)
    expect(encoded).not.toContain("</script>")
    expect(encoded).not.toContain("<script>")
    expect(encoded).not.toContain("<!--")
    expect(encoded).not.toContain("-->")
    expect(encoded).not.toContain("\u2028")
    expect(encoded).not.toContain("\u2029")
    expect(encoded).toContain("\\u003c/script\\u003e")
    expect(encoded).toContain("\\u003c!-- hi --\\u003e")
    expect(JSON.parse(encoded)).toEqual(payload)
  })

  test("escapeHtml escapes HTML special characters", () => {
    expect(escapeHtml(`<a href="x">&'test'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;test&#39;&lt;/a&gt;"
    )
  })
})

describe("checkStaticHtml", () => {
  test("passes when prose code and diff JSON contain URLs and CSS snippets", () => {
    const specJson = safeJsonForScript({
      title: "Diff sample",
      blocks: [
        PanelBlockSchema.make({
          title: "URL example",
          code: 'const u = new URL("https://example.com/api")\nconst css = "body { background: #fff; height: 100vh; }"'
        })
      ]
    })
    const html = BASE_VALID_HTML(
      `<p>See <code>new URL("https://example.com")</code> in prose.</p>
       <script id="ev-spec-json" type="application/json">${specJson}</script>`
    )
    expect(checkStaticHtml(html)).toEqual([])
  })

  test("fails on real external iframe src", () => {
    const html = BASE_VALID_HTML(
      '<iframe src="https://evil.example/embed" title="embed"></iframe>'
    )
    const issues = checkStaticHtml(html)
    expect(issues.some((i) => i.includes("<iframe src="))).toBe(true)
  })

  test("fails on real external img srcset", () => {
    const html = BASE_VALID_HTML(
      '<img srcset="https://cdn.example/a.png 1x, https://cdn.example/b.png 2x" alt="chart">'
    )
    const issues = checkStaticHtml(html)
    expect(issues.some((i) => i.includes("<img srcset="))).toBe(true)
  })

  test("fails on inline style with external url(...)", () => {
    const html = BASE_VALID_HTML(
      '<div style="background-image: url(https://cdn.example/bg.png)">Hi</div>'
    )
    const issues = checkStaticHtml(html)
    expect(issues.some((i) => i.includes("inline style"))).toBe(true)
  })

  test("fails on external svg use href", () => {
    const html = BASE_VALID_HTML(
      '<svg role="img" aria-label="Icon"><use href="https://cdn.example/icons.svg#arrow"></use></svg>'
    )
    const issues = checkStaticHtml(html)
    expect(issues.some((i) => i.includes("<use href="))).toBe(true)
  })

  test.each([
    "@layer base { body { min-height: 100vh; } }",
    "@container (width > 1px) { body { min-height: 100vh; } }",
    '@charset "utf-8"; @layer base, page; body { min-height: 100vh; }',
    '@import "data:text/css;base64,YQ=="; @media print { body { min-height: 100vh; } }'
  ])("finds a body rule in %s", (css) => {
    expect(checkStaticHtml(BASE_VALID_HTML("<p>Hi</p>", css))).toEqual([
      expect.stringContaining("viewport height (vh)")
    ])
  })

  test("a line height of 100% is no height", () => {
    const css = "body { line-height: 100%; }"
    expect(checkStaticHtml(BASE_VALID_HTML("<p>Hi</p>", css))).toEqual([])
    expect(
      checkStaticHtml(BASE_VALID_HTML("<p>Hi</p>", "body { height: 100%; }"))
    ).toEqual([expect.stringContaining("sets height: 100%")])
  })

  test("fails on vh units in html/body CSS", () => {
    const html = BASE_VALID_HTML("<p>Hi</p>", "body { min-height: 100vh; }")
    const issues = checkStaticHtml(html)
    expect(issues.some((i) => i.includes("viewport height (vh)"))).toBe(true)
  })

  test("fails on opaque background in t3 mode body", () => {
    const html = BASE_VALID_HTML("<p>Hi</p>", "body { background: #ffffff; }")
    const issues = checkStaticHtml(html)
    expect(issues.some((i) => i.includes("opaque background"))).toBe(true)
  })

  test("allows opaque background on standalone mode body selector", () => {
    const html = BASE_VALID_HTML(
      "<p>Hi</p>",
      'body[data-mode="standalone"] { background: #ffffff; }',
      'data-mode="standalone"'
    )
    expect(checkStaticHtml(html)).toEqual([])
  })
})

describe("parsePrRef", () => {
  test("parses #123 and 123 with optional repo", () => {
    expect(Effect.runSync(parsePrRef("#123"))).toEqual({ number: 123 })
    expect(
      Effect.runSync(parsePrRef("456", "MaxFabian25/effect-visual"))
    ).toEqual({
      number: 456,
      repo: "MaxFabian25/effect-visual"
    })
  })

  test("parses full GitHub pull URL", () => {
    expect(
      Effect.runSync(
        parsePrRef("https://github.com/MaxFabian25/effect-visual/pull/42/files")
      )
    ).toEqual({
      number: 42,
      repo: "MaxFabian25/effect-visual"
    })
  })

  test("refuses a URL and a repository that contradict each other", () => {
    const url = "https://github.com/example/shop/pull/42"
    expect(Effect.runSync(parsePrRef(url, "Example/Shop")).number).toBe(42)
    expect(Effect.runSync(Effect.flip(parsePrRef(url, "a/b"))).message).toBe(
      "The URL names example/shop, but --repo names a/b."
    )
  })

  test("rejects malformed PR refs", () => {
    const exit = Effect.runSyncExit(parsePrRef("not-a-pr"))
    expect(exit._tag).toBe("Failure")
  })
})

test("check --browser doesn't pass a page whose errors and console it can't read", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ev-browser-"))
  await writeFile(path.join(dir, "page.html"), BASE_VALID_HTML("<p>Hi</p>"))
  // Every command of this browser works, but `errors` fails and `console` gives no JSON.
  await writeFile(
    path.join(dir, "agent-browser"),
    `#!${process.execPath}
import { appendFileSync, readFileSync } from "node:fs"
const args = process.argv.slice(2).join(" ").slice(0, 80)
appendFileSync("log", args + "\\n")
const last = (pattern) => [...readFileSync("log", "utf8").matchAll(pattern)].at(-1)?.[1]
const result = { width: Number(last(/viewport (\\d+)/g)), scheme: last(/media (\\w+)/g), issues: [] }
console.log(args.endsWith(" console") ? "not json" : JSON.stringify({ success: true, data: { result } }))
if (args.endsWith(" errors")) process.exit(1)
`,
    { mode: 0o755 }
  )
  const cli = path.resolve(import.meta.dirname, "../src/cli/index.ts")
  const { exitCode, stderr } = Bun.spawnSync(
    [process.execPath, cli, "check", "page.html", "--browser"],
    {
      cwd: dir,
      env: {
        ...process.env,
        PATH: `${dir}${path.delimiter}${process.env.PATH}`
      }
    }
  )
  expect(exitCode).toBe(1)
  const issues = stderr.toString()
  expect(issues).toContain("could not read the page's uncaught errors")
  expect(issues).toContain("could not read the page's console: not json")
})

describe("CLI basic commands", () => {
  test("schema and --help succeed with exit code 0", async () => {
    expect(await Effect.runPromise(runCli(["schema"]))).toBe(0)
    expect(await Effect.runPromise(runCli(["--help"]))).toBe(0)
  })

  test("a title may start with a minus, and a forgotten one is still named", async () => {
    const failure = async (...title: ReadonlyArray<string>) => {
      const input = ["-i", "missing.json", "-o", "page.html"]
      const error = await Effect.runPromise(
        Effect.flip(runCli(["compile", "--title", ...title, ...input]))
      )
      return error.message
    }
    expect(await failure("-40 °C: does it start?")).toContain(
      "Failed to read missing.json"
    )
    expect(await failure()).toBe("Missing value for --title.")
    expect(await failure("--check")).toBe("Missing value for --title.")
  })

  test("--shots announces no pictures for a page that isn't there", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "ev-shots-"))
    const cli = path.resolve(import.meta.dirname, "../src/cli/index.ts")
    const old = path.join(dir, "pictures/missing-390-light.png")
    await Bun.write(old, "a picture of an earlier check")
    await utimes(old, 0, 0)
    const { exitCode, stdout } = Bun.spawnSync(
      [process.execPath, cli, "check", "missing.html", "--shots", "pictures"],
      { cwd: dir }
    )
    expect(exitCode).toBe(1)
    expect(stdout.toString()).toBe("")
  })

  test("schema prints one part, and names the parts for an unknown one", async () => {
    const cli = path.resolve(import.meta.dirname, "../src/cli/index.ts")
    const schema = (part: string) =>
      Bun.spawnSync([process.execPath, cli, "schema", part])
    const { stdout } = schema("explanation")
    expect(stdout.toString()).toMatch(
      /^\{\n {2}"usage": "A page that explains/u
    )
    const unknown = schema("figure")
    expect(unknown.exitCode).toBe(1)
    expect(unknown.stderr.toString()).toContain(
      "explanation, model, document, blocks"
    )
  })
})

describe("compileVisualDocument end-to-end", () => {
  test("compiles a valid document and passes checkStaticHtml", async () => {
    const result = await Effect.runPromise(
      compileVisualDocument({
        title: "End-to-End Smoke",
        subtitle: "Compiler and static audit",
        blocks: [
          PanelBlockSchema.make({
            title: "Summary",
            paragraphs: ["Self-contained visual compiled by effect-visual."],
            code: 'const url = new URL("https://example.com")',
            lang: "ts"
          })
        ]
      })
    )

    expect(result.bytes).toBeGreaterThan(0)
    expect(result.bundleBytes).toBeGreaterThan(0)
    expect(result.html).toContain('id="ev-app"')
    expect(result.html).toContain('id="ev-spec-json"')
    expect(checkStaticHtml(result.html)).toEqual([])
  })

  test("one source produces two offline views with the same evidence", async () => {
    const context = {
      source: "Sample <A> & <B>",
      date: "March 2026",
      conclusion: "The last stop has the longest wait.",
      limits: "One route, one day."
    }
    const input = {
      title: "Where was the longest wait?",
      context,
      blocks: [
        PanelBlockSchema.make({
          title: "Stops",
          paragraphs: ["A: 5 min", "B: 8 min"]
        })
      ]
    }
    const inline = await Effect.runPromise(compileVisualDocument(input))
    const file = await Effect.runPromise(
      compileVisualDocument(input, { mode: "standalone" })
    )
    expect(inline.doc?.mode).toBe("t3")
    expect({ ...file.doc }).toEqual({ ...inline.doc, mode: "standalone" })
    for (const result of [inline, file]) {
      expect(result.doc?.context).toEqual(context)
      expect(result.html.match(/data:font\/woff2;base64,d09GMg/g)).toHaveLength(
        2
      )
      expect(
        result.html.match(/SIL OPEN FONT LICENSE Version 1\.1/g)
      ).toHaveLength(2)
      expect(result.html).toContain("font-family: 'Geist Mono'")
      expect(result.html).not.toContain(context.source)
      expect(checkStaticHtml(result.html)).toEqual([])
    }
    expect(inline.warnings).toEqual([])
    const blankQuestion = await Effect.runPromiseExit(
      compileVisualDocument({ ...input, title: " " })
    )
    const blankOverride = await Effect.runPromiseExit(
      compileVisualDocument(input, { title: " " })
    )
    expect([blankQuestion._tag, blankOverride._tag]).toEqual([
      "Failure",
      "Failure"
    ])
    for (const incomplete of [
      { source: "A" },
      { ...context, date: " " },
      { ...context, unknown: "B" }
    ]) {
      const result = await Effect.runPromiseExit(
        compileVisualDocument({ ...input, context: incomplete })
      )
      expect(result._tag).toBe("Failure")
    }
  })

  test("computeGraphLayout shifts cyclic back edges and wide labels into positive bounds", () => {
    const layout = computeGraphLayout(
      [
        { id: "a", label: "Queue" },
        { id: "b", label: "Worker" },
        { id: "c", label: "Store" }
      ],
      [
        { from: "a", to: "b", label: "pull" },
        { from: "b", to: "c", label: "write" },
        { from: "c", to: "a", label: "retry" }
      ],
      760
    )
    expect(layout.orientation).toBe("horizontal")
    for (const n of layout.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(24)
      expect(n.y).toBeGreaterThanOrEqual(24)
      expect(n.x + n.width).toBeLessThanOrEqual(layout.width)
      expect(n.y + n.height).toBeLessThanOrEqual(layout.height)
    }
    for (const e of layout.edges) {
      expect(e.lx).toBeGreaterThan(0)
      expect(e.ly).toBeGreaterThan(12)
      expect(e.lx).toBeLessThan(layout.width)
      expect(e.ly).toBeLessThan(layout.height)
    }
  })

  test("auditRenderedFragmentA11y catches unlabelled SVG, div onclick, and nameless button", () => {
    const issues = auditRenderedFragmentA11y(
      '<div class="ev-root"><svg viewBox="0 0 10 10"></svg><div onclick="x()">hi</div><button type="button"></button></div>'
    )
    const joined = issues.join("\n")
    expect(joined).toContain("<svg>")
    expect(joined).toContain("onclick")
    expect(joined).toContain("Accessible name")
  })

  test("every theme preset passes WCAG contrast in light and dark mode", () => {
    for (const style of ThemeStyleSchema.literals) {
      const preset = VISUAL_PRESETS[style]
      for (const scheme of ["light", "dark"] as const) {
        expect(auditThemeContrast(themeContrastPairs(preset[scheme]))).toEqual(
          []
        )
      }
    }
  })
})
