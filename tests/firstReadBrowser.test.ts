import { expect, test } from "vite-plus/test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import {
  CompareBlockSchema,
  FigureBlockSchema,
  PrWorkbenchBlockSchema,
  StepperBlockSchema
} from "../src/schema/index.js"

test.skipIf(Bun.which("agent-browser") === null)(
  "the first read includes every frame, annotation and step, even below the fold",
  async () => {
    const { html } = await Effect.runPromise(
      compileVisualDocument({
        title: "Where does the extra water go?",
        mode: "standalone",
        context: {
          source: "Two-litre tank",
          date: "18 December 2026",
          conclusion: "The tank can hold one more litre.",
          limits: "No drain."
        },
        blocks: [
          FigureBlockSchema.make({
            title: "A tank fills",
            height: 100,
            layout: "sequence",
            frames: [
              {
                label: "Before",
                caption: "There is space for another litre.",
                drawing: {
                  alt: "The water is halfway up a two-litre tank.",
                  paths: [{ d: "M80 10V90H220V10" }, { d: "M80 50H220" }],
                  labels: [{ x: 8, y: 54, text: "1 litre" }],
                  notes: [
                    { x: 150, y: 24, label: "Air", text: "The top is open." }
                  ]
                }
              },
              {
                label: "After",
                equation: "1 + 1 = 2",
                caption: "The tank is full."
              }
            ]
          }),
          StepperBlockSchema.make({
            title: "Water balance",
            steps: [
              {
                id: "in",
                label: "Add",
                summary: "Pour in two litres.",
                code: "total = 1 + 2"
              },
              {
                id: "out",
                label: "Spill",
                summary: "One litre overflows.",
                callout: {
                  title: "Check",
                  text: "The level stays at two litres."
                }
              }
            ]
          }),
          CompareBlockSchema.make({
            title: "Capacity",
            beforeLabel: "Original vessel",
            afterLabel: "Larger vessel",
            rows: [
              { label: "Volume remaining", before: 2, after: 3, unit: "L" }
            ]
          })
        ]
      })
    )
    const dir = await mkdtemp(join(tmpdir(), "ev-read-"))
    const file = join(dir, "water.html")
    const audit = async (change: string) => {
      await writeFile(file, html.replace("</body>", change + "</body>"))
      return Effect.runPromise(checkHtmlFile(file, { browser: true }))
    }
    try {
      expect(await audit("")).toEqual([])
      const hidden = await audit(`<style>
        .ev-panel + .ev-panel { margin-top: 1200px; }
        @media (max-width: 400px) {
          [data-ev-frame] svg text:first-of-type { visibility: hidden; }
          [data-ev-frame]:last-child { opacity: 0; }
          .ev-panel:nth-of-type(2) [data-ev-first-read] { display: none; }
        }
      </style>`)
      for (const text of [
        "1 litre",
        "The tank is full.",
        "One litre overflows."
      ]) {
        expect(
          hidden.filter((issue) => issue.includes(text)),
          hidden.join("\n")
        ).toHaveLength(2)
      }
      expect(hidden.filter((issue) => !issue.includes("390px"))).toEqual([])
      const nested = await audit(`<style>
        @media (max-width: 400px) {
          .ev-read-steps code, .ev-finding { display: none; }
          .ev-intro h1 { max-height: 8px; overflow: hidden; }
          .ev-read-steps .ev-callout { visibility: hidden; }
          .ev-frames li::marker { content: ''; }
        }
      </style>`)
      for (const text of [
        "total = 1 + 2",
        "The level stays at two litres.",
        "The tank can hold one more litre.",
        "Where does the extra water go?",
        "note number"
      ]) {
        expect(
          nested.filter((issue) => issue.includes(text)),
          nested.join("\n")
        ).toHaveLength(2)
      }
      const lost = await audit(`<script>
        new MutationObserver(() => {
          document.querySelectorAll('[data-ev-frame] svg path').forEach(path => path.remove())
          document.querySelector('[data-ev-frame]:nth-child(2)')?.remove()
          document.querySelector('.ev-read-steps section:nth-child(2)')?.remove()
          document.querySelector('.ev-read-steps code')?.remove()
        }).observe(document.body, { childList: true, subtree: true })
      </script>`)
      for (const text of ["Before", "After", "Spill", "total = 1 + 2"]) {
        expect(
          lost.filter((issue) => issue.includes(text)),
          lost.join("\n")
        ).toHaveLength(4)
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  90_000
)

test.skipIf(Bun.which("agent-browser") === null)(
  "each comparison value has a visible label and keeps its requested relative change",
  async () => {
    const { html } = await Effect.runPromise(
      compileVisualDocument({
        title: "Did on-time delivery improve?",
        blocks: [
          CompareBlockSchema.make({
            title: "East depot",
            beforeLabel: "1 Dec",
            afterLabel: "11 Dec",
            rows: [
              {
                label: "On time",
                before: 80,
                after: 90,
                unit: "%",
                showRelativeChange: true
              }
            ]
          })
        ]
      })
    )
    const dir = await mkdtemp(join(tmpdir(), "ev-compare-"))
    const file = join(dir, "depot.html")
    const audit = async (change: string) => {
      await writeFile(file, html.replace("</body>", change + "</body>"))
      return Effect.runPromise(checkHtmlFile(file, { browser: true }))
    }
    try {
      expect(await audit("")).toEqual([])
      const hidden = await audit(`<style>
        @media (max-width: 400px) {
          .ev-compare td .ev-sub { display: none; }
          .ev-compare td::before { content: none; }
        }
        @media (min-width: 700px) {
          .ev-compare thead { visibility: hidden; }
          .ev-compare .ev-title { color: transparent; }
        }
      </style>`)
      for (const width of [390, 728]) {
        const issues = hidden.filter((issue) => issue.includes(width + "px"))
        for (const label of ['"1 Dec"', '"11 Dec"', '"Delta"']) {
          expect(
            issues.filter((issue) => issue.includes(label)),
            hidden.join("\n")
          ).toHaveLength(2)
        }
        expect(issues.filter((issue) => issue.includes("+12.5%"))).toHaveLength(
          width === 390 ? 2 : 0
        )
      }
      expect(
        hidden.filter((issue) =>
          issue.includes('transparent text "East depot"')
        )
      ).toHaveLength(2)
      const lost = await audit(`<script>
        new MutationObserver(() => {
          document.querySelector('.ev-compare td .ev-sub')?.remove()
        }).observe(document.body, { childList: true, subtree: true })
      </script>`)
      expect(lost.filter((issue) => issue.includes("On time"))).toHaveLength(4)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  90_000
)

test.skipIf(Bun.which("agent-browser") === null)(
  "a dependency map fits even when the workbench is the only block",
  async () => {
    const nodes = ["ui", "store", "model", "client"].map((id) => ({
      id,
      label: id + ".ts"
    }))
    const { html } = await Effect.runPromise(
      compileVisualDocument({
        title: "Imports",
        blocks: [
          PrWorkbenchBlockSchema.make({
            title: "Review imports",
            files: [],
            graph: {
              nodes,
              edges: nodes
                .slice(1)
                .map(({ id }) => ({ from: "ui", to: id, label: "uses" }))
            }
          })
        ]
      })
    )
    const dir = await mkdtemp(join(tmpdir(), "ev-imports-"))
    const file = join(dir, "imports.html")
    try {
      await writeFile(file, html)
      expect(
        await Effect.runPromise(checkHtmlFile(file, { browser: true }))
      ).toEqual([])
      await writeFile(
        file,
        html.replace("</style>", ".ev-fit svg { min-width: 460px; }</style>")
      )
      const overflow = await Effect.runPromise(
        checkHtmlFile(file, { browser: true })
      )
      expect(overflow.join("\n")).toContain("dependency graph")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60_000
)
