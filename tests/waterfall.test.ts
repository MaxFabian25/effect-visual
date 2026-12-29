import { describe, expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"
import { HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Window } from "happy-dom"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import {
  ChartBlockSchema,
  ChartEndingSchema,
  PlaygroundBlockSchema,
  PlaygroundRangeControlSchema
} from "../src/schema/blocks.js"
import type { ChartEnding } from "../src/schema/blocks.js"
import { decodeVisualDocumentSync } from "../src/schema/index.js"
import { VisualApp } from "../src/ui/App.js"

interface Cash {
  readonly categories: ReadonlyArray<string>
  readonly values: ReadonlyArray<number | string>
  readonly ending?: ChartEnding
  readonly unit?: string
}

const chart = ({ values, ...rest }: Cash) => ({
  ariaLabel: "Cash",
  chartType: "waterfall",
  series: [{ name: "Cash", values }],
  ...rest
})

const chartBlock = ChartBlockSchema.make({
  title: "Cash",
  ariaLabel: "Cash",
  chartType: "waterfall",
  categories: [],
  series: [{ name: "Cash", values: [] }]
})

const document = (cash: Cash) => ({
  title: "Cash",
  blocks: [{ ...chartBlock, ...chart(cash) }]
})

const playground = PlaygroundBlockSchema.make({
  title: "Cash",
  controls: [
    PlaygroundRangeControlSchema.make({
      id: "sales",
      label: "Sales",
      min: 0,
      max: 200,
      value: 45
    })
  ],
  outputs: []
})

const trial = (cash: Cash) => ({
  title: "Cash",
  blocks: [{ ...playground, chart: chart(cash) }]
})

const decodeEnding = Schema.decodeUnknownSync(
  Schema.fromJsonString(ChartEndingSchema),
  { onExcessProperty: "error" }
)

const draw = async (cash: Cash) => {
  const doc = decodeVisualDocumentSync(document(cash))
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(VisualApp, { doc })
  )
  const win = new Window()
  const dom = new win.DOMParser().parseFromString(html, "text/html")
  const bars = [...dom.querySelectorAll("g[data-category]")].map((bar) => {
    const rect = bar.querySelector("rect")
    const top = Number(rect?.getAttribute("y"))
    return {
      name: bar.lastElementChild?.textContent,
      value: bar.querySelector("text")?.textContent,
      top,
      bottom: top + Number(rect?.getAttribute("height")),
      fill: rect?.getAttribute("fill")
    }
  })
  const rows = [...dom.querySelectorAll("tbody tr")].map((row) =>
    [...row.children].map((cell) => cell.textContent)
  )
  const ends = (line: string) =>
    ["x1", "x2", "y1", "y2"].map((end) =>
      Number(dom.querySelector(line)?.getAttribute(end))
    )
  const zero = ends("line[data-baseline]")
  const gridline = ends("svg g > line")
  const legend = Object.fromEntries(
    [...dom.querySelectorAll(".ev-legend-item")].map((item) => [
      item.textContent,
      item.querySelector(".ev-legend-swatch")?.getAttribute("style")
    ])
  )
  win.close()
  return { bars, rows, zero, gridline, legend }
}

const refusal = (doc: unknown) => {
  try {
    decodeVisualDocumentSync(doc)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  return "accepted"
}

const cash = {
  categories: ["Opening", "Sales", "Rent"],
  values: [100, 45, -18]
}

describe("How a waterfall ends", () => {
  test("adds the changes to the opening balance and draws the ending from zero", async () => {
    const { bars, rows, legend } = await draw({ ...cash, unit: "$" })
    expect(bars.map(({ name, value }) => [name, value])).toEqual([
      ["Opening", "$100"],
      ["Sales", "+$45"],
      ["Rent", "-$18"],
      ["End", "$127"]
    ])
    expect(rows.at(-1)).toEqual(["End", "$127"])
    const [opening, , rent, end] = bars
    if (!opening || !rent || !end) throw new Error("Four bars were expected")
    expect(end.bottom).toBeCloseTo(opening.bottom)
    expect(end.top).toBeCloseTo(rent.bottom)
    expect((end.bottom - end.top) / (opening.bottom - opening.top)).toBeCloseTo(
      1.27
    )
    const colour = (index: number) => `background: ${bars[index]?.fill ?? ""}`
    expect(legend).toEqual({
      "Start and end": colour(0),
      Increase: colour(1),
      Decrease: colour(2)
    })
    expect(end.fill).toBe(opening.fill ?? "")
    expect(new Set(Object.values(legend)).size).toBe(3)
  })

  test("draws an ending below zero downwards from zero", async () => {
    const { bars, zero, gridline } = await draw({
      categories: ["Opening", "Loss"],
      values: [50, -80]
    })
    const [opening, loss, end] = bars
    expect(end?.value).toBe("-30")
    expect(end?.top).toBeCloseTo(opening?.bottom ?? 0)
    expect(end?.bottom).toBeCloseTo(loss?.bottom ?? 0)
    const top = end?.top ?? Number.NaN
    expect(zero).toEqual([...gridline.slice(0, 2), top, top])
    const above = await draw(cash)
    expect(above.zero).toEqual([Number.NaN, Number.NaN, Number.NaN, Number.NaN])
  })

  test("bars without room for the unit leave it to the axis", async () => {
    const shown = async (count: number) => {
      const values = [40, ...Array.from({ length: count }, () => 12.5)]
      const categories = values.map((_, i) => String(i))
      return (await draw({ categories, values, unit: "%" })).bars[1]?.value
    }
    expect(await shown(3)).toBe("+12.5 pp")
    expect(await shown(9)).toBe("+12.5")
  })

  test.each([
    [[0.1, 0.2], "0.3"],
    [[0.3, -0.1, -0.2], "0"],
    [[1.001, -1], "0.001"],
    [[250], "250"]
  ])("%j ends at %s without rounding noise", async (values, ending) => {
    const categories = values.map((_, i) => `Step ${String(i)}`)
    expect((await draw({ categories, values })).rows.at(-1)).toEqual([
      "End",
      ending
    ])
    const stated = { value: Number(ending) }
    expect(refusal(document({ categories, values, ending: stated }))).toBe(
      "accepted"
    )
  })

  test.each([
    ["End", [100, 45, -18, 127]],
    ["Ultimo", [100, 45, -18, 127]],
    ["Closing", [50, -80, -30]],
    ["Total", [33.3, 33.3, 33.3, 100]],
    ["End", [100, 45, -18, 130]]
  ])(
    "a last value %s in %j is refused, and both repairs in the message are accepted",
    async (name, values) => {
      const steps = values.map((_, i) => `Step ${String(i)}`)
      const categories = [...steps.slice(0, -1), name]
      const message = refusal(document({ categories, values }))
      expect(message).toContain("draws the ending itself")
      const [asBalance, asChange] = [
        ...message.matchAll(/"ending": (\{.*?\})/g)
      ].map((match) => decodeEnding(match[1]))
      expect(asBalance).toEqual({ label: name, value: values.at(-1) ?? 0 })
      const shorter = {
        categories: categories.slice(0, -1),
        values: values.slice(0, -1),
        ending: asBalance ?? { value: 0 }
      }
      const reply = refusal(document(shorter))
      if (values.at(-1) === 127 || values.at(-1) === -30)
        expect(reply).toBe("accepted")
      else expect(reply).toContain("The values add up to")
      const { bars } = await draw({
        categories,
        values,
        ending: asChange ?? { value: 0 }
      })
      expect(bars).toHaveLength(values.length + 1)
    }
  )

  test.each([
    ["Total", [100, 45, -18]],
    ["Total returns", [100, 45, -18]],
    ["Fees", [5, -5, 0]],
    ["Tue", [3, 1, 2, 5]],
    ["Sales", [100, 97]]
  ])("a last change called %s in %j is accepted", (name, values) => {
    const steps = values.map((_, i) => `Step ${String(i)}`)
    const categories = [...steps.slice(0, -1), name]
    expect(refusal(document({ categories, values }))).toBe("accepted")
  })

  test("a stated ending has to match the values, and says what to repair", async () => {
    const stated = (value: number, values = cash.values) =>
      refusal(
        document({
          categories: ["Opening", "Sales", "Rent", "Closing"].slice(
            0,
            values.length
          ),
          values,
          ending: { label: "Balance", value }
        })
      )
    expect(stated(127)).toBe("accepted")
    expect(stated(130)).toContain("add a step for the difference of 3.")
    expect(stated(127, [...cash.values, 127])).toContain(
      "Leave out the last value"
    )
    expect(stated(254, [...cash.values, 127])).toBe("accepted")
    const { bars } = await draw({
      ...cash,
      ending: { label: "Ultimo", value: 127 }
    })
    expect(bars.at(-1)).toMatchObject({ name: "Ultimo", value: "127" })
  })

  test("the ending has a name of its own and belongs to a waterfall", () => {
    const twice = { ...cash, ending: { label: "sales ", value: 127 } }
    expect(refusal(document(twice))).toContain("another label")
    const doc = document({ ...cash, ending: { value: 127 } })
    const bars = doc.blocks.map((block) => ({ ...block, chartType: "bar" }))
    expect(refusal({ ...doc, blocks: bars })).toContain(
      "Only a waterfall has an ending"
    )
  })

  test("an ending without an opening balance is refused", () => {
    const empty = { categories: [], values: [] }
    for (const make of [document, trial]) {
      expect(refusal(make({ ...empty, ending: { value: 10 } }))).toContain(
        "needs an opening balance"
      )
      expect(refusal(make(empty))).toBe("accepted")
      const opening = { categories: ["Opening"], values: [10] }
      expect(refusal(make({ ...opening, ending: { value: 10 } }))).toBe(
        "accepted"
      )
    }
  })
})

describe("A waterfall that follows controls", () => {
  const formulas = { ...cash, values: [100, "sales", -18] }

  test("the ending is checked at the starting inputs and then follows them", async () => {
    const counted = {
      categories: [...cash.categories, "Closing"],
      values: [...formulas.values, "100 + sales - 18"]
    }
    expect(refusal(trial(counted))).toContain("draws the ending itself")
    expect(refusal(trial({ ...formulas, ending: { value: 130 } }))).toContain(
      "The values add up to 127"
    )

    const doc = decodeVisualDocumentSync(
      trial({ ...formulas, ending: { label: "Closing", value: 127 } })
    )
    await Effect.gen(function* () {
      const s = yield* HtmlPlay.make(VisualApp, { doc })
      yield* s.change(HtmlLocator.label("Inspect: Cash"), "3")
      yield* s.expect(Locator.text("Closing: Cash 127")).toExist()
      yield* s.type(HtmlLocator.role("slider"), "145")
      yield* s.expect(Locator.text("Closing: Cash 227")).toExist()
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.mergeAll(TestHost.layer(), TestClock.layer())),
      Effect.runPromise
    )
  })

  test("a formula that fails shows its message in place of the chart", async () => {
    const failing = trial({ ...cash, values: [100, "sales / 0", -18] })
    const { html } = await Effect.runPromise(
      HtmlServer.renderToHtml(VisualApp, {
        doc: decodeVisualDocumentSync(failing)
      })
    )
    expect(html).toContain("The chart needs a valid number")
    const { warnings } = await Effect.runPromise(compileVisualDocument(failing))
    expect(warnings).toStrictEqual([])
    const stated = { ...cash, values: [100, "sales / 0", -18] }
    expect(refusal(trial({ ...stated, ending: { value: 82 } }))).toBe(
      "accepted"
    )
  })

  test("a reader's input may make the last change equal the balance", async () => {
    const doc = decodeVisualDocumentSync(
      trial({ categories: ["Opening", "Sales"], values: [100, "sales"] })
    )
    await Effect.gen(function* () {
      const s = yield* HtmlPlay.make(VisualApp, { doc })
      yield* s.type(HtmlLocator.role("slider"), "100")
      yield* s.change(HtmlLocator.label("Inspect: Cash"), "2")
      yield* s.expect(Locator.text("End: Cash 200")).toExist()
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.mergeAll(TestHost.layer(), TestClock.layer())),
      Effect.runPromise
    )
  })
})

describe("Compiling a waterfall", () => {
  const compile = (doc: unknown) =>
    Effect.runPromise(compileVisualDocument(doc))

  test("prints the ending that nobody stated", async () => {
    const formulas = { ...cash, values: [100, "sales", -18] }
    for (const doc of [document(cash), trial(formulas)]) {
      const { warnings } = await compile(doc)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain('The waterfall "Cash" ends at 127')
    }
    for (const make of [document, trial]) {
      const stated = make({ ...cash, ending: { value: 127 } })
      expect((await compile(stated)).warnings).toStrictEqual([])
    }
    const lone = await compile(document({ categories: ["A"], values: [250] }))
    expect(lone.warnings).toHaveLength(1)
    const empty = { categories: [], values: [] }
    expect((await compile(document(empty))).warnings).toStrictEqual([])
    expect((await draw(empty)).bars).toStrictEqual([])
  })

  test.skipIf(Bun.which("agent-browser") === null)(
    "the browser check compares the drawn ending with the steps",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "ev-waterfall-"))
      const file = join(dir, "cash.html")
      const page = async (values: ReadonlyArray<number>) =>
        (
          await compile(
            document({
              categories: cash.categories.slice(0, values.length),
              values,
              ending: {
                label: "Closing",
                value: values.reduce((total, value) => total + value, 0)
              }
            })
          )
        ).html
      const cashPage = await page(cash.values)
      const audit = async (change: string, html = cashPage) => {
        await writeFile(
          file,
          html.replace(
            "</body>",
            () => `<script>
              const change = () => { ${change} }
              new MutationObserver(change).observe(document.body, { childList: true, subtree: true })
              change()
            </script></body>`
          )
        )
        return Effect.runPromise(checkHtmlFile(file, { browser: true }))
      }
      const ending = `document.querySelector('[data-category="Closing"]')`
      expect(await audit("")).toEqual([])
      expect((await audit(`${ending}?.remove()`)).join("\n")).toContain(
        'missing category "Closing"'
      )
      expect(
        (
          await audit(
            `${ending}?.querySelector('rect')?.setAttribute('height', '20')`
          )
        ).join("\n")
      ).toContain("the ending is not drawn from zero to its value")
      expect(
        (
          await audit(
            `document.querySelector('tbody tr:last-child td')?.setAttribute('data-value', '254')`
          )
        ).join("\n")
      ).toContain("the ending is not the sum of the steps")

      const set = (attribute: string, value: string) =>
        `${ending}?.querySelector('rect')?.setAttribute('${attribute}', '${value}')`
      const taller = `const bar = ${ending}?.querySelector('rect')
        if (bar && !bar.dataset.taller) {
          bar.dataset.taller = 'yes'
          bar.setAttribute('y', Number(bar.getAttribute('y')) - 9)
          bar.setAttribute('height', Number(bar.getAttribute('height')) + 9)
        }`
      const fromZero = await page([0, 10])
      const belowZero = await page([50, -80])
      for (const html of [
        fromZero,
        belowZero,
        await page([5, -5]),
        await page([0, 0])
      ])
        expect(await audit("", html)).toEqual([])
      for (const [change, html] of [
        [set("height", "1"), fromZero],
        [set("y", "0"), fromZero],
        [taller, fromZero],
        [set("y", "0"), belowZero]
      ] as const)
        expect((await audit(change, html)).join("\n")).toContain(
          "the ending is not drawn from zero to its value"
        )
    },
    180_000
  )
})
