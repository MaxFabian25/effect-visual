import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import {
  CompareBlockSchema,
  FigureBlockSchema,
  StepperBlockSchema
} from "../src/schema/index.js"

test.skipIf(Bun.which("agent-browser") === null)(
  "the first read includes every frame, annotation and step, even below the fold",
  async () => {
    const { html } = await Effect.runPromise(
      compileVisualDocument({
        title: "Where does the extra water go?",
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
              { id: "in", label: "Add", summary: "Pour in two litres." },
              { id: "out", label: "Spill", summary: "One litre overflows." }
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
      const lost = await audit(`<script>
        new MutationObserver(() => {
          document.querySelectorAll('[data-ev-frame] svg path').forEach(path => path.remove())
          document.querySelector('[data-ev-frame]:nth-child(2)')?.remove()
        }).observe(document.body, { childList: true, subtree: true })
      </script>`)
      for (const text of ["Before", "After"]) {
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
