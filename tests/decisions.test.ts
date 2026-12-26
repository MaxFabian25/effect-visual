import { expect, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"
import { HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { calculate, decide } from "../src/core/decision.js"
import {
  PlaygroundBlockSchema,
  PlaygroundRangeControlSchema,
  PlaygroundSelectControlSchema,
  RatesBlockSchema,
  VariantsBlockSchema,
  decodeVisualDocumentSync
} from "../src/schema/index.js"
import { VisualApp } from "../src/ui/App.js"
import { VariantsView } from "../src/ui/VariantsView.js"
import { PlaygroundView } from "../src/ui/PlaygroundView.js"

const layer = Layer.mergeAll(TestHost.layer(), TestClock.layer())
const example = async (name: string) =>
  decodeVisualDocumentSync(await Bun.file(`examples/${name}.json`).json())
    .blocks[0]
const workweek = async () =>
  Schema.decodeUnknownSync(PlaygroundBlockSchema, {
    onExcessProperty: "error"
  })(await example("workweek"))

test("the 22-hour optimum changes at five hours and the cheapest rescue needs three hours", async () => {
  const block = await workweek()
  const goal = block.decision
  if (!goal) throw new Error("Missing workweek goal")
  const four = decide(block, goal, { minimum: 4 })
  const five = decide(block, goal, { minimum: 5 })
  expect(four?.best).toEqual({ label: "Balance weekdays", cost: 22, result: 5 })
  expect(four?.alternative?.result).toBe(4)
  expect(four?.reversal?.best).toEqual(five?.best)
  expect(five?.best).toEqual({
    label: "Protect four days",
    cost: 22,
    result: 4
  })
  expect(five?.alternative?.result).toBe(3)
  expect(five?.cheapest?.cost).toBe(25)
  expect(decide(block, { ...goal, budget: 25 }, { minimum: 5 })?.best).toEqual(
    five?.cheapest
  )
  expect(
    decide(block, { ...goal, budget: 21 }, { minimum: 4 })?.best
  ).toBeUndefined()
  expect(
    decide(block, { ...goal, target: 6 }, { minimum: 4 })?.cheapest
  ).toBeUndefined()
  expect(
    decide(block, { ...goal, result: "1/0" }, { minimum: 4 })
  ).toBeUndefined()
  expect(
    Schema.is(PlaygroundBlockSchema)({
      ...block,
      decision: { ...goal, assumption: "x" }
    })
  ).toBe(false)
  expect(
    Schema.is(PlaygroundBlockSchema)({
      ...block,
      presets: [...(block.presets ?? []), { label: "Bad", values: { x: 1 } }]
    })
  ).toBe(false)
  for (const minimum of [4, 5]) {
    for (const preset of block.presets ?? []) {
      const { scope } = calculate(block, { minimum, ...preset.values })
      const { x, y, pair, extra } = preset.values
      const days = [
        2 + Number(x) + 2 * Number(pair),
        6 - Number(x),
        3 + Number(y) - Number(pair) + 3 * Number(extra),
        5 - Number(y),
        6 - Number(pair)
      ]
      expect(scope.hours).toBe(days.reduce((a, b) => a + b, 0))
      expect(scope.covered).toBe(days.filter((n) => n >= minimum).length)
      expect(scope.short).toBe(
        days.reduce((sum, n) => sum + Math.max(0, minimum - n), 0)
      )
    }
  }
})

test("decision plans must be reproducible with the displayed controls", async () => {
  const block = await workweek()
  const valid = Schema.is(PlaygroundBlockSchema)
  const minimum = PlaygroundSelectControlSchema.make({
    id: "minimum",
    label: "Daily minimum",
    options: [
      { label: "4 h", value: 4 },
      { label: "5 h", value: 5 }
    ]
  })
  const controls = block.controls.filter((c) => c.id !== "minimum")
  for (const bad of [
    { ...minimum, options: [] },
    { ...minimum, value: 6 },
    {
      ...minimum,
      options: [...minimum.options, { label: "Other", value: "5" }]
    }
  ]) {
    expect(valid({ ...block, controls: [...controls, bad] })).toBe(false)
  }
  const range = PlaygroundRangeControlSchema.make({
    id: "x",
    label: "Moved hours",
    value: 2,
    min: 0,
    max: 3
  })
  const replaceX = (control: unknown) => ({
    ...block,
    controls: [...block.controls.filter((c) => c.id !== "x"), control]
  })
  expect(valid(replaceX(range))).toBe(true)
  expect(valid(replaceX({ ...range, value: 0.3, step: 0.1 }))).toBe(true)
  for (const bad of [
    { ...range, step: 0 },
    { ...range, value: 0.25 },
    { ...range, step: 2 }
  ]) {
    expect(valid(replaceX(bad))).toBe(false)
  }
  const goal = block.decision
  if (!goal) throw new Error("Missing workweek goal")
  expect(
    decide(
      block,
      { ...goal, cost: "0.1 + 0.1 * x + extra", budget: 0.3 },
      { minimum: 4 }
    )?.best?.label
  ).toBe("Balance weekdays")
  expect(
    decide(
      block,
      { ...goal, cost: "(1 / 3) * 3 + extra", budget: 1 },
      { minimum: 4 }
    )?.best?.cost
  ).toBe(1)
  expect(
    decide(
      block,
      { ...goal, cost: "0.30000001 + extra", budget: 0.3 },
      { minimum: 4 }
    )?.best
  ).toBeUndefined()
  expect(
    decide(
      block,
      { ...goal, cost: 8_000_000_000_000_001, budget: 8_000_000_000_000_000 },
      { minimum: 4 }
    )?.best
  ).toBeUndefined()
  expect(
    decide(
      block,
      { ...goal, cost: 0.3000000000000001, budget: 0.3 },
      { minimum: 4 }
    )?.best
  ).toBeUndefined()
})

test("an output and the recommendation show their numbers without floating-point noise", async () => {
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(PlaygroundView, {
      block: PlaygroundBlockSchema.make({
        title: "Order",
        controls: [
          PlaygroundRangeControlSchema.make({
            id: "n",
            min: 1,
            max: 3,
            value: 3,
            label: "Boxes"
          })
        ],
        presets: [
          { label: "One", values: { n: 1 } },
          { label: "Three", values: { n: 3 } }
        ],
        outputs: [{ id: "price", label: "Price", expr: "n * 1.1", unit: "$" }],
        decision: {
          cost: "price",
          costUnit: "$",
          budget: 3,
          result: "n",
          target: 3,
          resultUnit: "boxes"
        }
      })
    })
  )
  expect(html).toContain(">$3.3</dd>")
  expect(html).toContain(
    "The smallest increase is $0.3 for Three (3 boxes for $3.3)."
  )
})

test("the trial, recommendation, feedback and chart agree at a fractional limit", async () => {
  const block = PlaygroundBlockSchema.make({
    title: "Sample weight",
    controls: [
      PlaygroundRangeControlSchema.make({
        id: "n",
        min: 1,
        max: 2,
        value: 2,
        label: "Volume"
      })
    ],
    presets: [
      { label: "Light", values: { n: 1 } },
      { label: "Full", values: { n: 2 } }
    ],
    outputs: [
      { id: "weight", label: "Weight", expr: "0.1 + n * 0.1", unit: "kg" }
    ],
    decision: {
      cost: "weight",
      costUnit: "kg",
      budget: 0.3,
      result: "n",
      target: 2,
      resultUnit: "mL"
    },
    feedback: [{ when: "weight <= 0.3", text: "Fits." }],
    chart: {
      ariaLabel: "Tray weight",
      chartType: "hbar",
      unit: "kg",
      categories: ["Tray"],
      series: [{ name: "Measured", values: ["weight"] }],
      referenceLine: { value: 0.3 }
    }
  })
  await Effect.gen(function* () {
    const page = yield* HtmlPlay.make(PlaygroundView, { block })
    yield* page.expect(Locator.text("Fits.")).toExist()
    yield* page.click(
      HtmlLocator.role("button", { name: "Tray: Measured 0.3 kg" })
    )
    yield* page.click("Copy current scenario")
    yield* page
      .expect(HtmlLocator.label("Current scenario"))
      .toHaveValue(
        [
          "Sample weight",
          "Preset: Full",
          "Volume: 2",
          "Weight: 0.3 kg",
          "Fits.",
          "Goal: at least 2 mL within 0.3 kg.",
          "Lowest cost to reach the goal: Full (2 mL for 0.3 kg).",
          "Next best within budget: Light (1 mL for 0.2 kg).",
          "Tray: Measured 0.3 kg",
          "Tray vs 0.3 kg: Measured matches"
        ].join("\n")
      )
  }).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise)
})

test("undefined returns block a comparison unless the formula guards zero spend", async () => {
  const block = PlaygroundBlockSchema.make({
    title: "Return",
    controls: [
      PlaygroundRangeControlSchema.make({
        id: "spend",
        min: 0,
        max: 50,
        value: 0,
        label: "Spend"
      })
    ],
    presets: [
      { label: "None", values: { spend: 0 } },
      { label: "Ads", values: { spend: 50 } }
    ],
    outputs: [
      { id: "roi", label: "Return", expr: "150/spend" },
      { id: "qualified", label: "Qualified", expr: "roi >= 2" }
    ],
    feedback: [{ when: "qualified", text: "Target achieved." }]
  })
  const goal = {
    cost: "spend",
    costUnit: "$",
    budget: 50,
    result: "qualified",
    target: 1,
    resultUnit: "goal"
  }
  for (const trial of [block, { ...block, decision: goal }]) {
    const { html } = await Effect.runPromise(
      HtmlServer.renderToHtml(PlaygroundView, { block: trial })
    )
    expect(html).not.toContain("Target achieved.")
    expect(html).not.toContain("None (1 goal")
  }
  expect(decide(block, goal, {})).toBeUndefined()
  const guarded = PlaygroundBlockSchema.make({
    ...block,
    decision: goal,
    outputs: [
      {
        id: "qualified",
        label: "Qualified",
        expr: "spend > 0 && 150/spend >= 2"
      }
    ],
    chart: {
      chartType: "hbar",
      ariaLabel: "Plan qualification",
      categories: ["Plan"],
      series: [{ name: "Qualified", values: ["qualified"] }]
    }
  })
  await Effect.gen(function* () {
    const page = yield* HtmlPlay.make(PlaygroundView, { block: guarded })
    const pick = Locator.text(
      "Lowest cost to reach the goal: Ads (1 goal for $50)."
    )
    yield* page.expect(pick).toExist()
    yield* page
      .expect(HtmlLocator.role("button", { name: "Plan: Qualified 0" }))
      .toExist()
    yield* page
      .expect(Locator.text("Target achieved.", { exact: false }))
      .toBeAbsent()
    yield* page.click(HtmlLocator.role("button", { name: "Ads" }))
    yield* page.expect(pick).toExist()
    yield* page
      .expect(HtmlLocator.role("button", { name: "Plan: Qualified 1" }))
      .toExist()
    yield* page.expect(Locator.text("Target achieved.")).toExist()
  }).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise)
})

test("overlapping partial presets keep the reader's last choice", async () => {
  const { decision: _, ...block } = await workweek()
  const presets = [
    { label: "Original", values: { x: 0 } },
    { label: "Move both", values: { x: 0, y: 0 } }
  ]
  await Effect.gen(function* () {
    const page = yield* HtmlPlay.make(PlaygroundView, {
      block: { ...block, presets }
    })
    const move = HtmlLocator.role("button", { name: "Move both" })
    yield* page.click(move)
    yield* page.expect(move).toHaveAttribute("aria-pressed", "true")
    yield* page.click("Reset")
    yield* page.expect(move).toHaveAttribute("aria-pressed", "false")
  }).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise)
})

test("keyboard and preset changes update the recommendation, chart, and explicit handoff", async () => {
  const block = await workweek()
  await Effect.gen(function* () {
    const page = yield* HtmlPlay.make(PlaygroundView, { block })
    yield* page.expect(Locator.text("5 of 5")).toExist()
    yield* page.click(
      HtmlLocator.role("button", { name: "Mon: Original 2 h · Trial 4 h" })
    )
    yield* page.keydown(
      HtmlLocator.role("radio", { name: "4 h" }),
      "ArrowRight"
    )
    yield* page.expect(Locator.text("1 of 5")).toExist()
    yield* page
      .expect(
        Locator.text(
          "Best attainable among these plans: Protect four days (4 days for 22 h)."
        )
      )
      .toExist()
    yield* page
      .expect(
        Locator.text(
          "The smallest increase is 3 h for Add three hours (5 days for 25 h)."
        )
      )
      .toExist()
    yield* page.click(HtmlLocator.role("button", { name: "Protect four days" }))
    yield* page.expect(Locator.text("4 of 5")).toExist()
    yield* page.click("Copy current scenario")
    const field = HtmlLocator.role("textbox", { name: "Current scenario" })
    yield* page
      .expect(field)
      .toHaveValue(
        [
          block.title,
          "Preset: Protect four days",
          "Daily minimum: 5 h",
          "Tuesday to Monday: 1 h",
          "Thursday to Wednesday: 0 h",
          "Give Monday 1 h each from Wednesday and Friday: Yes",
          "Add 3 new hours to Wednesday: No",
          "Days covered: 4 of 5",
          "Scheduled: 22 h",
          "Unfilled time: 3 h",
          "Five days need 5 × 5 = 25 h. Moving hours alone cannot close the 3 h gap.",
          "Goal: at least 5 days within 22 h.",
          "Best attainable among these plans: Protect four days (4 days for 22 h).",
          "Next best within budget: Original (3 days for 22 h).",
          "The smallest increase is 3 h for Add three hours (5 days for 25 h).",
          "Daily minimum at 4 h changes the pick to Balance weekdays (5 days for 22 h).",
          "Mon: Original 2 h · Trial 5 h",
          "Mon vs 5 h: Original 3 h below · Trial matches"
        ].join("\n")
      )
    yield* page.click("Reset")
    yield* page.expect(field).toBeAbsent()
    yield* page.expect(Locator.text("5 of 5")).toExist()
    yield* page
      .expect(
        HtmlLocator.role("button", { name: "Mon: Original 2 h · Trial 4 h" })
      )
      .toHaveAttribute("aria-pressed", "false")
  }).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise)
})

test("pooling uses counts, refuses overlapping or unknown groups and handles an empty base", async () => {
  const block = Schema.decodeUnknownSync(RatesBlockSchema, {
    onExcessProperty: "error"
  })(await example("rates"))
  const valid = Schema.is(RatesBlockSchema)
  for (const population of ["overlapping", "unknown"]) {
    expect(valid({ ...block, population })).toBe(false)
    expect(valid({ ...block, population, pool: false })).toBe(true)
  }
  expect(
    valid({ ...block, rows: [{ label: "A", numerator: 3, denominator: 2 }] })
  ).toBe(false)
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(VisualApp, {
      doc: {
        title: "Pooled",
        blocks: [
          RatesBlockSchema.make({
            ...block,
            rows: [
              ...block.rows,
              { label: "Empty", numerator: 0, denominator: 0 }
            ]
          })
        ]
      }
    })
  )
  expect(html).toContain("18 of 100")
  expect(html).toContain("18%")
  expect(html).toContain("No base")
})

test("edited designs stay local to each alternative and Reset restores the authored choices", async () => {
  const block = Schema.decodeUnknownSync(VariantsBlockSchema, {
    onExcessProperty: "error"
  })(await example("variants"))
  await Effect.gen(function* () {
    const page = yield* HtmlPlay.make(VariantsView, { block })
    const action = HtmlLocator.label("Button text")
    yield* page.type(action, "Keep private")
    yield* page.click("Filled button")
    yield* page.click(
      HtmlLocator.role("button", { name: "Edit Below the text" })
    )
    yield* page.expect(action).toHaveValue("Save")
    yield* page.click(
      HtmlLocator.role("button", { name: "Edit Beside the text" })
    )
    yield* page.expect(action).toHaveValue("Keep private")
    yield* page
      .expect(HtmlLocator.role("button", { name: "Filled button" }))
      .toHaveAttribute("aria-pressed", "true")
    yield* page.click("Reset")
    yield* page.expect(action).toHaveValue("Save")
    yield* page
      .expect(HtmlLocator.role("button", { name: "Filled button" }))
      .toHaveAttribute("aria-pressed", "false")
  }).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise)
})
