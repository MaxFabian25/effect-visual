import { describe, expect, test } from "bun:test"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Schema, Semaphore } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkBrowserHtml, checkHtmlFile } from "../src/compiler/check.js"
import {
  AmountsFigureSchema,
  BranchSourceSchema,
  FitFigureSchema,
  LayersFigureSchema,
  StepsFigureSchema,
  TimelineFigureSchema,
  ViewsFigureSchema
} from "../src/schema/explanation.js"
import { textWidth } from "../src/core/textWidth.js"
import type { ExplanationFigure } from "../src/schema/explanation.js"

const PATH = "`packages/server/src/http/middleware/auth.ts`"

const example = async (name: string): Promise<unknown> =>
  Bun.file(join(import.meta.dir, `../examples/explanation-${name}.json`)).json()

const explain = (...figures: ReadonlyArray<ExplanationFigure>) => ({
  explanation: {
    title: "Labels that need room",
    lead: "Every label can be read.",
    source: BranchSourceSchema.make({
      branch: "feat/labels",
      base: "origin/main",
      date: "2026-03-04",
      changed: { core: 5000, tests: 0, mechanical: 0 }
    }),
    sections: figures.map((figure) => ({
      heading: "Labels",
      text: "One figure.",
      figure,
      caption: `See ${PATH}. Blue is \`v2\`.`
    })),
    limits: [{ claim: "None.", text: "This page tests its figures." }]
  }
})
const state = (left: string, version: string) => ({
  when: "09:19",
  note: "installed",
  left: { name: left, version },
  right: { name: "API", version: "v1.0.0" }
})
const amounts = (
  unit: string,
  [limit, text]: readonly [number, string],
  ...rows: ReadonlyArray<readonly [string, number]>
) =>
  AmountsFigureSchema.make({
    unit,
    rows: rows.map(([label, value]) => ({ label, value })),
    limit: { value: limit, text }
  })
const timeline = (
  unit: string,
  ticks: ReadonlyArray<number>,
  at: number,
  ...spans: ReadonlyArray<readonly [number, number, string]>
) =>
  TimelineFigureSchema.make({
    unit,
    from: 0,
    to: ticks.at(-1) ?? 0,
    ticks,
    moment: { at, text: "error arrives" },
    panels: [
      {
        label: "Now",
        lanes: [
          {
            name: "A request with a long name",
            spans: spans.map(([from, to, text]) => ({ from, to, text }))
          }
        ],
        gap: { from: 0, to: at }
      }
    ]
  })

/** Labels that are longer, or stand closer to a line, than those of the examples. */
const PAGES: Record<string, () => unknown> = {
  small: () => example("small"),
  large: () => example("large"),
  "pairs, amounts and layers": () =>
    explain(
      FitFigureSchema.make({
        left: "Client",
        right: "Server",
        newest: "v2.14.0-release-candidate",
        states: [
          state("Order confirmation checkout validation handler", "v1.0.0"),
          state(
            "Order confirmation checkout handler",
            "v2.14.0-release-candidate"
          )
        ]
      }),
      amounts(
        "requests",
        [100, "maximum allowed"],
        ["Baseline", 10],
        ["Empty", 0],
        ["Peak", 200]
      ),
      amounts(
        "bytes",
        [500_000, "maximum allowed"],
        ["Baseline bundle on its own without plugins", 100_000],
        ["Compiled with a shared directory layout", 250_000]
      ),
      amounts(
        "bytes",
        [50_000, "maximum allowed"],
        ["Empty", 0],
        ["Huge", 1_000_000]
      ),
      LayersFigureSchema.make({
        layers: [
          {
            name: "Authentication service layer",
            parts: [{ text: "Login form" }, { text: "Tokens", mark: true }]
          },
          { name: "Database", parts: [{ text: "Tables" }] }
        ]
      })
    ),
  "wide letters and labels at a line": () =>
    explain(
      TimelineFigureSchema.make({
        unit: "clock",
        from: "09:00",
        to: "11:00",
        ticks: ["09:00", "10:00", "11:00"],
        moment: { at: "09:15", text: "error arrives" },
        panels: [
          {
            label: "Now",
            lanes: [
              {
                name: "Worker",
                spans: [{ from: "09:00", to: "11:00", text: "keeps running" }]
              }
            ]
          }
        ]
      }),
      timeline(
        "ms",
        [0, 500, 1000],
        360,
        [0, 330, "minimum width"],
        [330, 900, "main work"],
        [940, 1000, "www.maximum.com"]
      ),
      amounts(
        "requests/sec",
        [5000, "budget"],
        ["Before", 3000],
        ["After", 10_000]
      ),
      amounts(
        "requests",
        [500_000_000, "recommendation"],
        ["Small row", 10],
        ["Medium row", 500_000_000],
        ["Large row", 1_000_000_000]
      ),
      FitFigureSchema.make({
        left: "Client",
        right: "Server",
        newest: "v1.0.0",
        states: [
          {
            ...state("Orders", "v1.0.0"),
            note: "Calls `compileVisualFile`"
          }
        ]
      })
    ),
  "code that is wider than its label": () =>
    explain(
      FitFigureSchema.make({
        left: PATH,
        right: "Server",
        newest: "v1.0.0",
        states: [{ ...state(PATH, "v1.0.0"), when: PATH, note: PATH }]
      }),
      StepsFigureSchema.make({
        rows: [
          {
            label: PATH,
            steps: [{ text: "Open" }, { text: "Close", mark: true }],
            stop: { after: 1, text: "fails in `compileVisualDocument`" }
          },
          {
            label: "Now",
            steps: [{ text: PATH }, { text: "Close" }, { text: "Leave" }]
          }
        ]
      }),
      TimelineFigureSchema.make({
        unit: "ms",
        from: 0,
        to: 1000,
        ticks: [0, 500, 1000],
        moment: { at: 500, text: "calls `validateExplanationInput`" },
        panels: [
          {
            label: PATH,
            lanes: [{ name: PATH, spans: [{ from: 0, to: 900, text: "runs" }] }]
          }
        ]
      }),
      amounts("ms", [100, PATH], [PATH, 50], ["Now", 200]),
      LayersFigureSchema.make({
        layers: [
          { name: PATH, parts: [{ text: PATH, mark: true }], passes: PATH },
          { name: "Database", parts: [{ text: "Tables" }] }
        ]
      }),
      ViewsFigureSchema.make({
        arrange: "beside",
        views: [PATH, "Two", "Three"].map((label) => ({
          label,
          lines: [{ text: PATH }]
        }))
      })
    ),
  "a line at the start of a span or its text": () =>
    explain(
      TimelineFigureSchema.make({
        unit: "clock",
        from: "09:00",
        to: "11:00",
        ticks: ["09:00", "11:00"],
        moment: { at: "09:00", text: "starts" },
        panels: [
          {
            label: "Now",
            lanes: [
              {
                name: "Worker",
                spans: [{ from: "09:00", to: "11:00", text: "till" }]
              }
            ]
          }
        ]
      }),
      timeline("ms", [0, 500, 1000], 498.2, [200, 900, "`worker_loop`"])
    ),
  "a line right behind a path": () =>
    explain(
      timeline("ms", [0, 500, 1000], 882, [
        0,
        1000,
        "`packages/server/src/http/auth_mw.ts`"
      ])
    ),
  "times, steps and views": () =>
    explain(
      timeline("ms", [0, 250, 750, 1000], 400, [200, 900, "keeps running"]),
      timeline("ms", [0, 500, 1000], 500, [0, 450, "runs"]),
      timeline("ms", [0, 500, 1000], 850, [0, 30, "first"], [300, 700, "next"]),
      timeline(
        "bytes",
        [0, 2000, 4000, 6000, 8000, 10_000],
        9000,
        [0, 8000, "main work"],
        [8400, 8800, "cleanup handler"]
      ),
      StepsFigureSchema.make({
        rows: [
          ["WARNING", "TIMEOUT", "NETWORK", "SUMMARY"],
          ["One", "Check `compileVisualFile`", "Three", "Four", "Five"],
          ["SUCCESS", "Two", "Three", "Four"]
        ].map((steps) => ({
          label: "Now",
          steps: steps.map((text) => ({ text }))
        }))
      }),
      ViewsFigureSchema.make({
        arrange: "beside",
        views: ["`AuthenticationGatewayOutput`", "Two", "Three"].map(
          (label) => ({
            label,
            lines: [{ text: "ready", mark: true }]
          })
        )
      })
    )
}

/** The tests run side by side, with this many browsers at a time. */
const browsers = Semaphore.makeUnsafe(3)
/** The time of a test includes its wait for a browser. */
const TIMEOUT = 240_000

/** Compiles a page, plants a fault in it and gives what the browser check says. */
const audit = async (
  name: string,
  plant: (html: string) => string = (html) => html,
  check: (file: string) => ReturnType<typeof checkHtmlFile> = (file) =>
    checkHtmlFile(file, { browser: true })
) => {
  const dir = await mkdtemp(join(tmpdir(), "ev-explanation-"))
  try {
    const file = join(dir, "page.html")
    const { html } = await Effect.runPromise(
      compileVisualDocument(await PAGES[name]?.())
    )
    const planted = plant(html)
    await writeFile(file, planted)
    return await Effect.runPromise(browsers.withPermit(check(file)))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** The page is opened at 360, 390 and 728 px, in light and dark. */
const VIEWS = 6

const PAIRS = "pairs, amounts and layers"

describe.skipIf(Bun.which("agent-browser") === null)(
  "explanation pages in a browser",
  () => {
    test.concurrent.each(Object.keys(PAGES))(
      "%s: every label can be read",
      async (name) => {
        expect(await audit(name)).toEqual([])
      },
      TIMEOUT
    )

    test.concurrent(
      "a screen that is narrower than the page layout gets the one for a phone",
      async () => {
        const check = (file: string) =>
          checkBrowserHtml(file, { viewports: [601, 727] })
        expect(
          await audit("a line right behind a path", undefined, check)
        ).toEqual([])
      },
      TIMEOUT
    )

    test.concurrent(
      "the layout knows the width of every letter in the font of the page",
      async () => {
        const letters = [
          ...Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)),
          ...Array.from("–—‘’“”„•…™−×÷·€£§°æÆœŒøØßıþÞðÐéÅñ"),
          "`W`",
          "`é`"
        ]
        const dir = await mkdtemp(join(tmpdir(), "ev-letters-"))
        const run = async (...args: ReadonlyArray<string>) =>
          Bun.$`agent-browser --session ${`ev-letters-${String(process.pid)}`} ${args}`.text()
        try {
          const file = join(dir, "page.html")
          const { html } = await Effect.runPromise(
            compileVisualDocument(await example("small"))
          )
          const samples = letters
            .map((letter) => {
              const code = letter.length > 1
              const text = Bun.escapeHTML(code ? letter.slice(1, -1) : letter)
              return `<i style="position: absolute; font: ${code ? 14 : 15}00px ${code ? "Geist Mono" : "Geist"}">${text}</i>`
            })
            .join("")
          await writeFile(
            file,
            html.replace("</main>", `<div id="letters">${samples}</div></main>`)
          )
          await run("open", `file://${file}`)
          const measured = Schema.decodeSync(
            Schema.fromJsonString(Schema.Array(Schema.Finite)),
            { onExcessProperty: "error" }
          )(
            await run(
              "eval",
              "document.fonts.ready.then(() => Array.from(document.querySelectorAll('#letters i'), (el) => el.getBoundingClientRect().width))"
            )
          )
          expect(measured).toHaveLength(letters.length)
          // The samples are 100 times as large as the text of a figure.
          expect(
            letters.filter(
              (letter, i) =>
                Math.abs((measured[i] ?? 0) / 100 - textWidth(letter, "page")) >
                0.05
            )
          ).toEqual([])
        } finally {
          await run("close")
          await rm(dir, { recursive: true, force: true })
        }
      },
      TIMEOUT
    )

    test.concurrent.each([
      ["#141416", "#e4e4e7", "#7dd3fc"],
      ["#1e1e2e", "#cdd6f4", "#89b4fa"],
      ["#1a1b26", "#c0caf5", "#7dcfff"],
      ["#2e3440", "#eceff4", "#88c0d0"]
    ])(
      "marked text can be read on a host with %s, %s and %s",
      async (background, foreground, info) => {
        const host = `<style>:root { --background: ${background}; --foreground: ${foreground}; --info: ${info} }</style>`
        const under = async (added: string) =>
          (
            await audit(PAIRS, (html) =>
              html.replace("</main>", `${added}</main>`)
            )
          ).filter((issue) => issue.includes("WCAG contrast failure"))
        const [plain, stronger] = await Promise.all([
          under(host),
          under(
            `${host}<style>:root { --fill: color-mix(in srgb, var(--blue) 48%, var(--bg)) }</style>`
          )
        ])
        expect(plain).toEqual([])
        expect(stronger.join("\n")).toContain("Order confirmation")
      },
      TIMEOUT
    )

    test.concurrent.each([
      [
        "text that leaves its half",
        PAIRS,
        "</main>",
        "<style>.half .part { white-space: nowrap }</style></main>",
        "leaves its half"
      ],
      [
        "a label without a background on a line",
        PAIRS,
        "</main>",
        "<style>[data-ev-over] { background: none }</style></main>",
        'a line crosses the label "0 bytes"'
      ],
      [
        "a label that stands away from its line",
        PAIRS,
        "</main>",
        "<style>.over { padding-right: 40px }</style></main>",
        "stands away from its line"
      ],
      [
        "a drawn edge that isn't where its value belongs",
        "large",
        /data-ev-right="[\d.]+"/u,
        'data-ev-right="12"',
        "belongs at 12.0"
      ],
      [
        "an ordinary word that is cut in two",
        "small",
        "</main>",
        "<style>.step { max-width: 40px }</style></main>",
        'the word "library" is cut in two'
      ],
      [
        "two labels of a drawing that overlap",
        "large",
        'x="225" y="104"',
        'x="265" y="104"',
        'overlapping labels "40 m" and "30 m"'
      ]
    ])(
      "reports %s",
      async (_, name, from, to, message) => {
        const issues = await audit(name, (html) => {
          const planted = html.replace(from, to)
          expect(planted).not.toBe(html)
          return planted
        })
        expect(issues.join("\n")).toContain(message)
      },
      TIMEOUT
    )

    test.concurrent.each([
      [
        "two labels that overlap",
        "<style>.step.first > span { position: relative; left: 60% }</style>",
        'Figure 2 (Steps): overlapping labels "Look in its own folder" and "Find nothing"'
      ],
      [
        "a label that a line crosses",
        "<style>.row:first-child .bar code { position: relative; left: 60px }</style>",
        'Figure 1 (Amounts): a line crosses the label "500,710 bytes"'
      ],
      [
        "text that is cut off",
        "<style>h1 { height: 12px; overflow: hidden }</style>",
        'clipped or hidden h1 "The size of a pull request page"'
      ],
      [
        "text that is hidden",
        "<style>figcaption { visibility: hidden }</style>",
        'clipped or hidden figcaption "Blue is the page that grew.'
      ],
      [
        "a word that doesn't fit in its step",
        "<style>.step { max-width: 40px; overflow-wrap: normal }</style>",
        'clipped or hidden span "Pack the whole library"'
      ],
      [
        "an image that shows nothing",
        '<img alt="Order form" src="data:image/png;base64,iVBORw0KGgo=">',
        'the image "Order form" shows nothing'
      ],
      [
        "an image that is hidden",
        `<img alt="Order form" style="opacity: 0" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=">`,
        'clipped or hidden img "Order form"'
      ],
      ["a script", "<script>1</script>", "Explanation: the page has a script"]
    ])(
      "reports %s at every width and in both colour schemes",
      async (_, added, message) => {
        const issues = await audit("small", (html) =>
          html.replace("</main>", `${added}</main>`)
        )
        expect(
          issues.filter((issue) => issue.includes(message)),
          issues.join("\n")
        ).toHaveLength(VIEWS)
      },
      TIMEOUT
    )

    test.concurrent(
      "--shots saves the whole page in every view, and a PDF",
      async () => {
        const dir = await mkdtemp(join(tmpdir(), "ev-shots-"))
        const run = (...args: ReadonlyArray<string>) =>
          Bun.spawnSync(
            [
              process.execPath,
              join(import.meta.dir, "../src/cli/index.ts"),
              ...args
            ],
            // Without this, the browser would open outside the folder of this run.
            { cwd: dir, env: process.env }
          )
        try {
          const input = join(
            import.meta.dir,
            "../examples/explanation-small.json"
          )
          const compiled = run("compile", "-i", input, "-o", "page.html")
          expect(compiled.stdout.toString()).toMatch(
            /It uses 2 of 2 sections and \d+ of 320 words\./u
          )
          const { exitCode, stdout } = run(
            "check",
            "page.html",
            "--shots",
            "new/pictures"
          )
          expect(exitCode, stdout.toString()).toBe(0)
          const folder = join(dir, "new/pictures")
          const files = [...(await readdir(folder))].sort()
          expect(files).toEqual([
            "page-390-dark.png",
            "page-390-light.png",
            "page-728-dark.png",
            "page-728-light.png",
            "page-print.pdf"
          ])
          const contents = await Promise.all(
            files.map((file) => readFile(join(folder, file)))
          )
          const [narrowDark, narrow, wideDark, wide, pdf] = contents
          // A PNG keeps its width and height as two numbers from byte 16.
          for (const [picture, width] of [
            [narrowDark, 390],
            [narrow, 390],
            [wideDark, 728],
            [wide, 728]
          ] as const) {
            expect(picture?.readUInt32BE(16)).toBe(width)
            expect(picture?.readUInt32BE(20)).toBeGreaterThan(1200)
          }
          expect(narrowDark?.equals(narrow ?? Buffer.alloc(0))).toBe(false)
          expect(pdf?.subarray(0, 5).toString()).toBe("%PDF-")

          const two = run("check", "a.html", "b.html", "--shots", "new")
          expect(two.exitCode).toBe(1)
          expect(two.stderr.toString()).toContain("one HTML file at a time")
        } finally {
          await rm(dir, { recursive: true, force: true })
        }
      },
      TIMEOUT
    )

    test.concurrent(
      "reports a page whose figures are gone",
      async () => {
        const issues = await audit("small", (html) =>
          html.replaceAll(/<figure[\s\S]*?<\/figure>/gu, "")
        )
        expect(
          issues.filter((issue) => issue.includes("the page has no figure"))
        ).toHaveLength(VIEWS)
      },
      TIMEOUT
    )
  }
)
