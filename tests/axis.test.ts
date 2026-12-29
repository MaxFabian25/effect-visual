import { describe, expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Window } from "happy-dom"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import { roundTicks } from "../src/core/axis.js"
import { chartLabelWidth } from "../src/core/textWidth.js"
import { ChartBlockSchema } from "../src/schema/blocks.js"
import type { ChartBlock } from "../src/schema/blocks.js"
import { ChartView } from "../src/ui/ChartView.js"

const LONG_UNIT = "kilowatt-hours per household"

const chart = (
  chartType: ChartBlock["chartType"],
  values: ReadonlyArray<number>,
  unit?: string
) =>
  ChartBlockSchema.make({
    title: `${chartType} in ${unit ?? "no unit"}`,
    ariaLabel: `${chartType} of ${values.join(", ")} in ${unit ?? "no unit"}`,
    chartType,
    categories: values.map((_, i) => `C${String(i)}`),
    series: [{ name: "S", values }],
    ...(unit !== undefined && { unit })
  })

const draw = async (block: ChartBlock) => {
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(ChartView, { block })
  )
  const win = new Window()
  const dom = new win.DOMParser().parseFromString(html, "text/html")
  const texts = (selector: string) =>
    [...dom.querySelectorAll(selector)].map((el) => el.textContent)
  const heights = (selector: string, attribute: string) =>
    [...dom.querySelectorAll(selector)].map((el) =>
      Number(el.getAttribute(attribute))
    )
  const drawn = {
    ticks: texts("g[data-tick] text"),
    room: heights("g[data-tick] text", "x"),
    lines: heights("g[data-tick] line", "y1"),
    tops: heights("g[data-category] rect", "y"),
    labels: texts("g[data-category] > g > text"),
    totals: texts("g[data-category] > text:not(:last-child)"),
    legend: texts(".ev-legend-item")
  }
  win.close()
  return drawn
}

describe("The numbers on a vertical axis", () => {
  test.each([
    [0, 145, [0, 50, 100, 150]],
    [-18, 100, [-25, 0, 25, 50, 75, 100]],
    [0, 1_250_000, [0, 250_000, 500_000, 750_000, 1_000_000, 1_250_000]],
    [-145, 0, [-150, -100, -50, 0]],
    [0, 0.3, [0, 0.1, 0.2, 0.3]],
    [99.996, 99.9995, [99.996, 99.997, 99.998, 99.999, 100]],
    [0, 0.00012, [0, 0.000025, 0.00005, 0.000075, 0.0001, 0.000125]]
  ])("from %d to %d go in round steps", (min, max, ticks) => {
    expect(roundTicks(min, max)).toEqual(ticks)
  })

  test("cover every value in at most six lines", () => {
    for (let i = 0; i < 2000; i++) {
      const min = Math.sin(i) * 10 ** ((i % 19) - 6)
      const range = Math.abs(Math.cos(i * 7)) * 10 ** ((i % 13) - 3)
      const max = min + range + Math.abs(min) * 1e-9
      const ticks = roundTicks(min, max)
      const [first = Number.NaN] = ticks
      const last = ticks.at(-1) ?? Number.NaN
      const seen = `${String(min)} to ${String(max)}: ${ticks.join(", ")}`
      expect(first, seen).toBeLessThanOrEqual(min + Math.abs(min) * 1e-12)
      expect(last, seen).toBeGreaterThanOrEqual(max - Math.abs(max) * 1e-12)
      expect(ticks.length, seen).toBeLessThanOrEqual(6)
      expect(new Set(ticks).size, seen).toBe(ticks.length)
    }
  })

  test("are round and carry the unit in the waterfall that lost a digit", async () => {
    const { ticks, lines, tops } = await draw({
      ...chart("waterfall", [100, 45, -18], "EUR"),
      ending: { label: "Closing", value: 127 }
    })
    expect(ticks).toEqual(["0 EUR", "50 EUR", "100 EUR", "150 EUR"])
    expect(Math.min(...tops)).toBeGreaterThan(Math.min(...lines))
  })

  test.each([
    ["EUR", 1_250_000],
    [LONG_UNIT, 12_345_678_900],
    ["ms", 5]
  ])("have room for their widest label in %s up to %d", async (unit, most) => {
    const { ticks, room } = await draw(
      chart("line", [-most / 5, most / 2, most], unit)
    )
    const widest = Math.max(...ticks.map((label) => chartLabelWidth(label)))
    expect(ticks).toHaveLength(room.length)
    expect(Math.min(...room)).toBeGreaterThanOrEqual(widest)
  })

  test("reach the totals of a stack above and below zero", async () => {
    const { ticks } = await draw({
      ...chart("stacked", [60, -30]),
      series: ["S", "T"].map((name) => ({ name, values: [60, -30] }))
    })
    expect(ticks).toEqual(["-100", "-50", "0", "50", "100", "150"])
  })

  test("leave a long unit to one line above the chart", async () => {
    for (const type of ["waterfall", "stacked", "line", "area"] as const) {
      const long = await draw(chart(type, [100, 45, 18], LONG_UNIT))
      expect(long.ticks.at(0)).toBe("0")
      expect(long.legend).toContain(`Unit: ${LONG_UNIT}`)
      const short = await draw(chart(type, [100, 45, 18], "EUR"))
      expect(short.ticks.at(0)).toBe("0 EUR")
      expect(short.legend).not.toContain("Unit: EUR")
    }
  })

  test("replace the values above bars that have no room for them", async () => {
    const roomy = await draw(chart("bar", [310, 290, 260], "kWh"))
    expect(roomy.labels).toEqual(["310 kWh", "290 kWh", "260 kWh"])
    expect(roomy.ticks).toEqual([])
    const values = [310, 311, 312, 313, 314]
    const tight = await draw(chart("bar", values, LONG_UNIT))
    expect(tight.labels).toEqual([])
    expect(tight.ticks).toEqual(["0", "100", "200", "300", "400"])
    expect(tight.legend).toEqual([`Unit: ${LONG_UNIT}`])
  })

  test("leave out values at different heights only when they would touch", async () => {
    const apart = await draw(
      chart("bar", [100, 10, 100, 10, 100], "DKK per customer")
    )
    expect(apart.labels).toHaveLength(5)
    const level = await draw(
      chart("bar", [100, 99, 98, 97, 96], "DKK per customer")
    )
    expect(level.labels).toEqual([])
    const eight = await draw(chart("bar", [1, 2, 3, 4, 5, 6, 7, 8]))
    expect(eight.labels).toHaveLength(8)
    const nine = await draw(chart("bar", [1, 2, 3, 4, 5, 6, 7, 8, 9]))
    expect(nine.labels).toEqual([])
  })

  test("give a total without its unit, or none, when the slot is narrower", async () => {
    const totals = async (count: number, value: number, unit: string) =>
      (
        await draw(
          chart(
            "stacked",
            Array.from({ length: count }, () => value),
            unit
          )
        )
      ).totals
    expect(await totals(3, 40, "EUR")).toEqual(["40 EUR", "40 EUR", "40 EUR"])
    expect(await totals(3, 40, LONG_UNIT)).toEqual(["40", "40", "40"])
    expect(await totals(10, 1_234_567_890, "EUR")).toEqual([])
  })

  test("follow the known values when a waterfall misses a step", async () => {
    const { ticks } = await draw({
      ...chart("waterfall", [100, 0, 45]),
      series: [{ name: "S", values: [100, null, 45] }]
    })
    expect(ticks).toEqual(["0", "20", "40", "60", "80", "100"])
  })
})

test.skipIf(Bun.which("agent-browser") === null).each([
  ["EUR", [1_250_000, 450_000, -180_000]],
  [LONG_UNIT, [100, 45, -18]],
  ["EUR", [0.00012, 0.00005, -0.00002]],
  ["DKK per customer", [-1_234_567_890, -450, -18]]
] as const)(
  "a page shows every axis in full in %s for %j",
  async (unit, values) => {
    const many = Array.from({ length: 3 }, () => values).flat()
    const blocks = [
      chart("waterfall", values, unit),
      chart("bar", values, unit),
      chart("bar", many, unit),
      {
        ...chart("grouped", values, unit),
        series: ["S", "T"].map((name) => ({ name, values }))
      },
      chart("stacked", values, unit),
      chart("line", values, unit),
      chart("area", values, unit)
    ]
    const { html } = await Effect.runPromise(
      compileVisualDocument({ title: "Axes", mode: "standalone", blocks })
    )
    const file = join(await mkdtemp(join(tmpdir(), "ev-axis-")), "axes.html")
    await writeFile(file, html)
    expect(
      await Effect.runPromise(checkHtmlFile(file, { browser: true }))
    ).toEqual([])
  },
  90_000
)
