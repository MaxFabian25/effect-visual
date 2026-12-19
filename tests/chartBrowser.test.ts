import { expect, test } from "vite-plus/test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import {
  ChartBlockSchema,
  PanelBlockSchema,
  PlaygroundBlockSchema,
  PlaygroundRangeControlSchema,
  PlaygroundToggleControlSchema,
  StepperBlockSchema
} from "../src/schema/blocks.js"

const chart = {
  chartType: "bar" as const,
  categories: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  series: [{ name: "Hours", values: [2, 6, 3, 5, 6] }]
}

test.skipIf(Bun.which("agent-browser") === null)(
  "browser checks chart evidence inside scrollports, including below the fold",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "ev-chart-"))
    const file = join(dir, "rota.html")
    const audit = async (html: string) => {
      await writeFile(file, html)
      return Effect.runPromise(checkHtmlFile(file, { browser: true }))
    }
    try {
      const { html } = await Effect.runPromise(
        compileVisualDocument({
          title: "Does every shift have cover?",
          mode: "standalone",
          blocks: [
            ChartBlockSchema.make({
              title: "Rota",
              ariaLabel: "Original hours",
              ...chart
            }),
            PlaygroundBlockSchema.make({
              title: "Try a swap",
              controls: [
                PlaygroundToggleControlSchema.make({
                  id: "swap",
                  label: "Swap",
                  value: false
                })
              ],
              outputs: [
                { id: "monday", label: "Monday", expr: "swap ? 6 : 2" }
              ],
              chart: {
                ...chart,
                ariaLabel: "Revised hours",
                series: [
                  { name: "Hours", values: ["monday", "swap ? 2 : 6", 3, 5, 6] }
                ]
              }
            }),
            ChartBlockSchema.make({
              ...chart,
              title: "Compare",
              chartType: "hbar",
              ariaLabel: "Both plans",
              series: [
                ...chart.series,
                { name: "Trial", values: [4, 4, 4, 4, 6] }
              ],
              referenceLine: { label: "Minimum", value: 4 }
            }),
            PlaygroundBlockSchema.make({
              title: "Compare with target",
              controls: [],
              outputs: [{ id: "midweek", label: "Wednesday", expr: "2 + 1" }],
              chart: {
                chartType: "hbar",
                ariaLabel: "Computed",
                categories: chart.categories,
                series: [
                  { name: "Plan", values: ["2 - 2", -1, "midweek", 4, 5] }
                ],
                referenceLine: { value: 4 }
              }
            })
          ]
        })
      )
      const styled = (css: string) =>
        html.replace(
          "</style>",
          () => `.ev-panel + .ev-panel { margin-top: 1000px; } ${css}</style>`
        )
      const issues = await audit(
        styled(`
        @media (max-width: 400px) {
          .ev-chart-box { width: 300px; }
          .ev-panel:first-of-type .ev-chart-box { overflow: hidden; }
          .ev-chart-box svg { overflow: visible; }
          .ev-panel:first-of-type svg text { transform: translateX(42px); }
          .ev-panel:nth-of-type(2) svg rect { transform: translateX(42px); }
          .ev-paired .ev-bar-row:last-child > .ev-measure:last-child { opacity: 0; }
          .ev-paired .ev-bar-row:first-of-type line { visibility: hidden; }
        }
      `)
      )
      for (const scheme of ["light", "dark"]) {
        expect(issues.join("\n")).toContain(
          `[${scheme}@390px]: Chart "Original hours": clipped or hidden evidence`
        )
        expect(issues.join("\n")).toContain(
          `[${scheme}@390px]: Chart "Revised hours": clipped or hidden evidence`
        )
      }
      expect(
        issues.filter(
          (s) => s.includes("Original hours") && s.includes('text "Fri"')
        )
      ).toHaveLength(2)
      expect(
        issues.filter(
          (s) => s.includes("Revised hours") && s.includes('rect "Fri"')
        )
      ).toHaveLength(2)
      expect(
        issues.filter(
          (s) =>
            s.includes("Both plans") &&
            s.includes('span "6"') &&
            s.includes('line "Mon"')
        )
      ).toHaveLength(2)
      expect(
        issues.filter(
          (s) => s.includes("728px") || s.includes("horizontal overflow")
        )
      ).toEqual([])
      const clipped = await audit(
        styled(`
          @media (max-width: 400px) {
            .ev-panel:nth-of-type(-n+2) .ev-chart-box { clip-path: inset(0 25% 0 0); }
            .ev-panel:nth-of-type(3) .ev-chart-box {
              transform-origin: top left; transform: scale(.9); overflow: hidden;
            }
            .ev-paired { width: 110%; }
          }
        `)
      )
      for (const label of ["Original hours", "Revised hours", "Both plans"]) {
        expect(
          clipped.filter((s) => s.includes('Chart "' + label + '": clipped')),
          clipped.join("\n")
        ).toHaveLength(2)
      }
      expect(clipped.filter((s) => !s.includes("390px"))).toEqual([])
      const missing = await audit(
        html.replace(
          "</body>",
          `<script>
        function dropMarks() {
          document.querySelector('.ev-paired [data-category="Fri"]')?.remove()
          document.querySelector('.ev-panel:first-of-type [data-category="Mon"] rect')?.remove()
          document.querySelector('.ev-panel:first-of-type [data-category="Thu"] g text')?.remove()
          document.querySelector('.ev-differences [data-category="Wed"] rect')?.remove()
          document.querySelector('.ev-differences [data-category="Tue"] .ev-measure + .ev-measure')?.remove()
          document.querySelector('.ev-paired .ev-bars-head span:nth-child(2)')?.remove()
          document.querySelector('.ev-panel:nth-of-type(2) [data-category="Tue"] text:last-child')?.remove()
        }
        new MutationObserver(dropMarks).observe(document.body, { childList: true, subtree: true })
        dropMarks()
      </script></body>`
        )
      )
      for (const reason of [
        'missing category "Fri"',
        'missing category "Tue"',
        'missing mark for "Mon"',
        'missing mark for "Wed"',
        'missing or inconsistent value for "Thu"',
        'missing difference for "Tue"',
        'missing series "Trial"'
      ]) {
        expect(
          missing.filter((s) => s.includes(reason)),
          missing.join("\n")
        ).toHaveLength(4)
      }
      expect(await audit(styled(".ev-table { width: 1200px; }"))).toEqual([])
      const inline = await Effect.runPromise(
        compileVisualDocument({
          mode: "t3",
          title: "Can the delay fit?",
          blocks: [
            PlaygroundBlockSchema.make({
              title: "Set a delay",
              controls: [
                PlaygroundRangeControlSchema.make({
                  id: "delay",
                  label: "Delay",
                  min: 0,
                  max: 400,
                  value: 200,
                  unit: "ms"
                })
              ],
              outputs: [{ id: "twice", label: "Double", expr: "2 * delay" }]
            }),
            PanelBlockSchema.make({ title: "Rule", code: "2 * delay" }),
            StepperBlockSchema.make({
              title: "Trace",
              steps: [
                {
                  id: "result",
                  label: "Result",
                  summary: "Double the delay.",
                  code: "400 ms"
                }
              ]
            })
          ]
        })
      )
      expect(await audit(inline.html)).toEqual([])
      const wrongFace = inline.html.replace(
        "</style>",
        ".ev-code code { font-family: monospace }</style>"
      )
      expect(
        (await audit(wrongFace)).filter((s) => s.includes("Geist Mono"))
      ).toHaveLength(4)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  90_000
)
