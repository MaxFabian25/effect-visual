import { describe, expect, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"
import { HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Window } from "happy-dom"
import {
  ChartBlockSchema,
  CompareBlockSchema,
  PlaygroundBlockSchema,
  PlaygroundToggleControlSchema
} from "../src/schema/blocks.js"
import {
  decodeVisualDocumentSync,
  RatesBlockSchema
} from "../src/schema/index.js"
import { VisualApp } from "../src/ui/App.js"
import { ChartView } from "../src/ui/ChartView.js"
import { CompareView } from "../src/ui/CompareView.js"
import { PlaygroundView } from "../src/ui/PlaygroundView.js"

const playLayer = Layer.mergeAll(TestHost.layer(), TestClock.layer())

const page = (html: string) => {
  const win = new Window()
  const doc = new win.DOMParser().parseFromString(html, "text/html")
  return { doc, [Symbol.dispose]: () => win.close() }
}

describe("Comparing measured rates", () => {
  test("uptime below 100% remains distinct in totals, trial results and axis labels", async () => {
    const rates = RatesBlockSchema.make({
      title: "Checks",
      population: "disjoint",
      pool: true,
      rows: [
        { label: "A", numerator: 99999, denominator: 100000 },
        { label: "B", numerator: 100000, denominator: 100000 }
      ]
    })
    const trial = PlaygroundBlockSchema.make({
      title: "Uptime",
      controls: [],
      outputs: [
        {
          id: "rate",
          expr: "100 * 99999 / 100000",
          label: "Service",
          format: "percent"
        }
      ],
      chart: {
        ariaLabel: "Uptime",
        chartType: "line",
        unit: "%",
        categories: ["A", "B", "C"],
        series: [{ name: "Availability", values: [99.996, 99.997, "rate"] }]
      }
    })
    const { html } = await Effect.runPromise(
      HtmlServer.renderToHtml(VisualApp, {
        doc: { title: "Uptime", blocks: [rates, trial] }
      })
    )
    using rendered = page(html)
    const doc = rendered.doc
    expect(
      [...doc.querySelectorAll(".ev-rate > strong:last-child")].map(
        (e) => e.textContent
      )
    ).toEqual(["99.999%", "100%", "99.9995%"])
    expect(doc.querySelector(".ev-kpi-val")?.textContent).toBe("99.999%")
    const ticks = [...doc.querySelectorAll(".ev-chart-box svg > g text")].map(
      (e) => e.textContent
    )
    expect(new Set(ticks).size).toBeGreaterThan(1)
    expect(new Set(ticks).size).toBe(ticks.length)
  })

  test("separates percentage points from optional relative change and interprets only explicit preferences", async () => {
    const block = CompareBlockSchema.make({
      title: "Completion",
      rows: [
        {
          label: "Completed",
          before: 80,
          after: 90,
          unit: "%",
          showRelativeChange: true,
          higherIsBetter: true
        },
        { label: "Share", before: 40, after: 50, unit: "%" },
        {
          label: "Failed",
          before: 0,
          after: 1,
          unit: "%",
          showRelativeChange: true,
          higherIsBetter: false
        },
        { label: "Delay", before: 0.3, after: 0.1, unit: "s" },
        { label: "Price", before: 10, after: 9, unit: "$" },
        { label: "Tiny", before: 100, after: 100.001, showRelativeChange: true }
      ]
    })
    const { html } = await Effect.runPromise(
      HtmlServer.renderToHtml(CompareView, { block })
    )
    using rendered = page(html)
    const cells = rendered.doc.querySelectorAll("tbody td:last-child")
    expect(cells[0]?.textContent).toContain("+10 percentage points")
    expect(cells[0]?.textContent).toContain("Relative change: +12.5%")
    expect(cells[0]?.classList.contains("ev-delta-pos")).toBe(true)
    expect(cells[1]?.textContent).toBe("+10 percentage points")
    expect(cells[1]?.className).not.toContain("ev-delta-")
    expect(cells[2]?.textContent).toContain("+1 percentage point")
    expect(cells[2]?.textContent).toContain(
      "Relative change undefined from zero"
    )
    expect(cells[2]?.classList.contains("ev-delta-neg")).toBe(true)
    expect(cells[3]?.textContent).toBe("-0.2 s")
    expect(cells[3]?.className).not.toContain("ev-delta-")
    expect(cells[4]?.textContent).toBe("-$1")
    expect(cells[5]?.textContent).toContain("Relative change: +0.001%")
  })
})

describe("Chart numbers", () => {
  const texts = async (chart: object) => {
    const block = ChartBlockSchema.make({
      title: "Amounts",
      ariaLabel: "Amounts",
      chartType: "stacked",
      categories: ["A"],
      series: [],
      ...chart
    })
    const { html } = await Effect.runPromise(
      HtmlServer.renderToHtml(ChartView, { block })
    )
    using rendered = page(html)
    return [...rendered.doc.querySelectorAll(".ev-chart-box svg text")].map(
      (e) => e.textContent
    )
  }

  test.each([
    [[0.1, 0.2, -0.3], undefined, "0"],
    [[1.234, 1.001], undefined, "2.235"],
    [[500 / 12, 500 / 70], undefined, "48.8095238095238"],
    [[-2, -3], "$", "-$5"]
  ])(
    "a stacked bar of %j shows its exact total",
    async (parts, unit, total) => {
      const series = parts.map((value, i) => ({
        name: `Part ${String(i)}`,
        values: [value]
      }))
      expect((await texts({ series, unit })).at(-2)).toBe(total)
    }
  )

  test("the totals of six stacked bars stay short enough for their slots", async () => {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]
    const third = 100 / 3
    const labels = await texts({
      unit: "$",
      categories: months,
      series: [
        { name: "Rent", values: months.map(() => third) },
        { name: "Power", values: [third, 1.5, 2, 2.5, 3, 3.5] }
      ]
    })
    expect(labels.slice(-12).filter((_, i) => i % 2 === 0)).toEqual([
      "$66.67",
      "$34.83",
      "$35.33",
      "$35.83",
      "$36.33",
      "$36.83"
    ])
  })

  test("evenly spaced gridlines carry evenly spaced numbers", async () => {
    const labels = await texts({
      chartType: "area",
      categories: ["A", "B"],
      series: [{ name: "Share", values: [0, 0.0463] }]
    })
    const [zero, ...ticks] = labels.slice(0, 5).map(Number)
    expect(zero).toBe(0)
    const step = (ticks[3] ?? 0) / 4
    expect(step).toBeGreaterThan(0)
    ticks.forEach((tick, i) => {
      expect(Math.abs(tick - step * (i + 1))).toBeLessThan(step * 0.1)
    })
  })
})

const dates = {
  ariaLabel: "Observed values",
  chartType: "line" as const,
  xScale: "time" as const,
  categories: ["2026-12-01", "2026-12-02", "2026-12-11"],
  series: [{ name: "Hours", values: [10, 20, 30] }]
}

describe("Time and gaps", () => {
  test.each(["bar", "grouped", "stacked", "waterfall"] as const)(
    "%s draws a measured zero as a line without giving it height",
    async (chartType) => {
      const block = ChartBlockSchema.make({
        title: "Changes",
        ariaLabel: "Measured changes",
        chartType,
        categories: ["A", "B", "C"],
        series: [
          {
            name: "Amount",
            values: [10, 0, chartType === "waterfall" ? -1 : null]
          }
        ]
      })
      const { html } = await Effect.runPromise(
        HtmlServer.renderToHtml(ChartView, { block })
      )
      using rendered = page(html)
      const doc = rendered.doc
      expect(doc.querySelectorAll('[data-category="A"] rect')).toHaveLength(1)
      expect(doc.querySelectorAll('[data-category="B"] rect')).toHaveLength(0)
      const zero = doc.querySelector('[data-category="B"] line[data-zero]')
      expect(zero).not.toBeNull()
      expect(zero?.getAttribute("y1")).toBe(zero?.getAttribute("y2"))
      if (chartType !== "waterfall") {
        expect(
          doc.querySelectorAll(
            '[data-category="C"] rect, [data-category="C"] line'
          )
        ).toHaveLength(0)
      }
    }
  )

  test.each(["line", "area", "sparkline"] as const)(
    "%s spaces dates by elapsed time only when requested",
    async (chartType) => {
      for (const xScale of ["time", undefined] as const) {
        const block = ChartBlockSchema.make({
          title: "Readings",
          ...dates,
          chartType,
          xScale
        })
        const { html } = await Effect.runPromise(
          HtmlServer.renderToHtml(ChartView, { block })
        )
        using rendered = page(html)
        const xs = [...rendered.doc.querySelectorAll("circle")].map((p) =>
          Number(p.getAttribute("cx"))
        )
        expect(xs).toHaveLength(3)
        const [first = 0, second = 0, third = 0] = xs
        expect(second - first).toBeGreaterThan(0)
        expect((third - second) / (second - first)).toBeCloseTo(
          xScale === "time" ? 9 : 1
        )
      }
    }
  )

  test.each(["line", "area", "sparkline"] as const)(
    "%s breaks the line and fill at a missing reading and keeps the original index",
    async (chartType) => {
      const block = ChartBlockSchema.make({
        title: "Readings",
        ariaLabel: "Arrival rate",
        chartType,
        categories: ["A", "B", "C", "D", "E", "F"],
        series: [{ name: "Rate", values: [2, 0, null, 0.001, 4] }],
        unit: "%"
      })
      const { html } = await Effect.runPromise(
        HtmlServer.renderToHtml(ChartView, { block })
      )
      using rendered = page(html)
      const circles = rendered.doc.querySelectorAll("circle")
      expect([...circles].map((p) => p.getAttribute("data-category"))).toEqual([
        "A",
        "B",
        "D",
        "E"
      ])
      const paths = [...rendered.doc.querySelectorAll("path")]
      const strokes = paths.filter((p) => p.getAttribute("fill") === "none")
      expect(strokes).toHaveLength(2)
      expect(paths).toHaveLength(chartType === "line" ? 2 : 4)
      expect(strokes[0]?.getAttribute("d")).not.toContain(
        String(circles[2]?.getAttribute("cx"))
      )
      expect(
        [...rendered.doc.querySelectorAll("tbody td")].map(
          (cell) => cell.textContent
        )
      ).toEqual(["2%", "0%", "No value", "0.001%", "4%", "No value"])
      await Effect.gen(function* () {
        const s = yield* HtmlPlay.make(ChartView, { block })
        const select = HtmlLocator.label("Inspect: Arrival rate")
        yield* s.change(select, "1")
        yield* s.expect(Locator.text("B: Rate 0%")).toExist()
        yield* s.change(select, "2")
        yield* s.expect(Locator.text("C: Rate No value")).toExist()
        yield* s.change(select, "3")
        yield* s.expect(Locator.text("D: Rate 0.001%")).toExist()
      }).pipe(Effect.scoped, Effect.provide(playLayer), Effect.runPromise)
    }
  )

  test("invalid time axes and values without categories fail at the document boundary", () => {
    const decode = (chart: unknown) =>
      decodeVisualDocumentSync({ title: "Readings", blocks: [chart] })
    const block = ChartBlockSchema.make({ title: "Dates", ...dates })
    const playground = PlaygroundBlockSchema.make({
      title: "Dates",
      controls: [],
      outputs: []
    })
    const linked = (chart: unknown) => ({ ...playground, chart })
    expect(decode(block).blocks).toHaveLength(1)
    expect(decode(linked(dates)).blocks).toHaveLength(1)
    for (const invalid of [
      { categories: ["2026-1-01", "2026-01-02", "2026-01-03"] },
      { categories: ["2026-02-29", "2026-03-01", "2026-03-02"] },
      { categories: ["2026-01-01", "2026-01-01", "2026-01-02"] },
      { categories: ["2026-02-01", "2026-01-31", "2026-02-02"] },
      { categories: ["2026-12-01", "2026-12-02"] },
      { chartType: "hbar" }
    ]) {
      expect(() => decode({ ...block, ...invalid })).toThrow(Schema.SchemaError)
      expect(() => decode(linked({ ...dates, ...invalid }))).toThrow(
        Schema.SchemaError
      )
    }
    expect(() =>
      decode({
        ...block,
        chartType: "waterfall",
        xScale: undefined,
        series: [{ name: "Part", values: [1, null, 3] }]
      })
    ).toThrow(Schema.SchemaError)
  })

  test("linked dates keep their spacing and a literal gap when a control changes", async () => {
    const block = PlaygroundBlockSchema.make({
      title: "Try a longer shift",
      controls: [
        PlaygroundToggleControlSchema.make({
          id: "more",
          label: "Extended",
          value: false
        })
      ],
      outputs: [],
      chart: {
        ...dates,
        series: [
          ...dates.series,
          { name: "Overtime", values: [0, null, "more ? 2 : 1"] }
        ]
      }
    })
    const { html } = await Effect.runPromise(
      HtmlServer.renderToHtml(PlaygroundView, { block })
    )
    using rendered = page(html)
    const xs = [...rendered.doc.querySelectorAll("circle")].map((p) =>
      Number(p.getAttribute("cx"))
    )
    expect(xs).toHaveLength(5)
    const [first = 0, second = 0, third = 0] = xs
    expect((third - second) / (second - first)).toBeCloseTo(9)
    await Effect.gen(function* () {
      const s = yield* HtmlPlay.make(PlaygroundView, { block })
      const select = HtmlLocator.label("Inspect: Observed values")
      yield* s.change(select, "1")
      yield* s
        .expect(Locator.text("2026-12-02: Hours 20 · Overtime No value"))
        .toExist()
      yield* s.change(select, "2")
      yield* s
        .expect(Locator.text("2026-12-11: Hours 30 · Overtime 1"))
        .toExist()
      yield* s.click(HtmlLocator.role("button", { name: "Extended" }))
      yield* s
        .expect(Locator.text("2026-12-11: Hours 30 · Overtime 2"))
        .toExist()
      yield* s.change(select, "1")
      yield* s
        .expect(Locator.text("2026-12-02: Hours 20 · Overtime No value"))
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(playLayer), Effect.runPromise)
  })
})

describe("Rate targets", () => {
  test("copies committed readings and target differences, not just the gap", () => {
    const block = ChartBlockSchema.make({
      title: "Completion",
      ariaLabel: "Measured rate",
      chartType: "hbar",
      categories: ["East", "West"],
      unit: "%",
      referenceLine: { label: "Target", value: 80 },
      series: [{ name: "Rate", values: [90, null] }]
    })
    return Effect.gen(function* () {
      const s = yield* HtmlPlay.make(ChartView, { block })
      const copy = HtmlLocator.role("button", { name: "Copy current scenario" })
      const snapshot = HtmlLocator.label("Current scenario")
      yield* s.click(HtmlLocator.role("button", { name: "East: Rate 90%" }))
      yield* s.click(copy)
      yield* s
        .expect(snapshot)
        .toHaveValue(
          "Completion\nEast: Rate 90%\nEast vs 80%: Rate 10 percentage points above"
        )
      yield* s.click(
        HtmlLocator.role("button", { name: "West: Rate No value" })
      )
      yield* s.click(copy)
      yield* s
        .expect(snapshot)
        .toHaveValue(
          "Completion\nWest: Rate No value\nWest vs 80%: Rate No value"
        )
    }).pipe(Effect.scoped, Effect.provide(playLayer), Effect.runPromise)
  })

  test("uses points for the target gap both in the row and when selected", async () => {
    const block = ChartBlockSchema.make({
      title: "Target",
      ariaLabel: "Measured rate",
      chartType: "hbar",
      categories: ["East", "West"],
      unit: "%",
      referenceLine: { label: "Target", value: 80 },
      series: [{ name: "Rate", values: [90, 79.999] }]
    })
    const { html } = await Effect.runPromise(
      HtmlServer.renderToHtml(ChartView, { block })
    )
    using rendered = page(html)
    expect(rendered.doc.querySelector(".ev-bar-row")?.textContent).toContain(
      "+10 pp"
    )
    expect(
      rendered.doc.querySelector(".ev-chart-legend")?.textContent
    ).toContain("percentage points")
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChartView, { block })
      s.click(HtmlLocator.role("button", { name: "East: Rate 90%" }))
        .expect(Locator.text("East vs 80%: Rate 10 percentage points above"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "West: Rate 79.999%" }))
        .expect(Locator.text("West vs 80%: Rate 0.001 percentage points below"))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })
})
