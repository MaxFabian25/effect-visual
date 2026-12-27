import { expect, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"
import { HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { auditMarkup } from "effect-ui-extra/a11y"
import { Window } from "happy-dom"
import {
  ConnectedBlockSchema,
  LinkedBlockSchema,
  RequestsBlockSchema,
  ScatterBlockSchema
} from "../src/schema/analysis.js"
import { ConnectedView } from "../src/ui/ConnectedView.js"
import { LinkedView } from "../src/ui/LinkedView.js"
import { RequestsView } from "../src/ui/RequestsView.js"
import { ScatterView } from "../src/ui/ScatterView.js"

const scatter = ScatterBlockSchema.make({
  title: "Test batches",
  ariaLabel: "Batches and measured throughput",
  xLabel: "Size",
  yLabel: "Jobs/s",
  intervalLabel: "Range",
  points: [
    { label: "A", x: 2, y: 30, interval: { low: 10, high: 50 } },
    { label: "B", x: 3, y: 40 },
    { label: "C", x: 6, y: 70, interval: { low: 60, high: 90 } }
  ]
})

const requests = RequestsBlockSchema.make({
  title: "Network timeline",
  ariaLabel: "Fetches since navigation",
  unit: "ms",
  requests: [
    { label: "Page", start: 0, end: 60 },
    { label: "Prices", start: 60, end: 320 },
    { label: "Image", start: 140, end: 400 }
  ]
})

const linked = LinkedBlockSchema.make({
  title: "Shipping",
  ariaLabel: "Price and delivery time",
  metrics: [{ label: "Price", unit: "€" }, { label: "Days" }],
  rows: [
    { id: "free", label: "Free", values: [0, null] },
    { id: "fast", label: "Priority", values: [8, 2] }
  ],
  initialId: "fast"
})

test("require meaningful intervals, a common clock, and unambiguous linked rows", () => {
  const point = scatter.points[0]
  const isScatter = Schema.is(ScatterBlockSchema)
  expect(isScatter({ ...scatter, intervalLabel: undefined })).toBe(false)
  expect(isScatter({ ...scatter, points: [{ ...point, y: 51 }] })).toBe(false)
  expect(isScatter({ ...scatter, points: [{ ...point, y: 10 }] })).toBe(true)
  const isTrace = Schema.is(RequestsBlockSchema)
  const timing = (start: number, end: number) =>
    isTrace({ ...requests, requests: [{ label: "Page", start, end }] })
  expect(timing(-1, 0)).toBe(false)
  expect(timing(2, 1)).toBe(false)
  expect(timing(0, 0)).toBe(true)
  const isLinked = Schema.is(LinkedBlockSchema)
  expect(isLinked({ ...linked, initialId: "missing" })).toBe(false)
  const row = linked.rows[0]
  expect(
    isLinked({
      ...linked,
      metrics: [{ label: "Price" }],
      rows: [{ ...row, values: [0] }],
      initialId: row.id
    })
  ).toBe(false)
  expect(
    isLinked({ ...linked, rows: [{ ...row, label: "Repeat" }, ...linked.rows] })
  ).toBe(false)
  expect(
    isLinked({ ...linked, rows: [{ ...row, values: [0] }, linked.rows[1]] })
  ).toBe(false)
})

test("scatter positions follow x distances and include both ends of each interval", async () => {
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(ScatterView, { block: scatter })
  )
  expect(auditMarkup(html)).toEqual([])
  const window = new Window()
  try {
    const page = new window.DOMParser().parseFromString(html, "text/html")
    const points = page.querySelectorAll("button[aria-pressed]")
    expect(points[0]?.getAttribute("style")).toContain("bottom:25%")
    expect(points[1]?.getAttribute("style")).toContain("left:25%")
    expect(points[2]?.getAttribute("style")).toContain("bottom:75%")
    expect(page.querySelector("tbody")?.textContent).toContain("60 to 90")
    expect(page.querySelector("tbody")?.textContent).toContain("No interval")
  } finally {
    window.close()
  }
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(ScatterView, { block: scatter })
    scene
      .click(HtmlLocator.role("button", { name: /^B ·/ }))
      .expect(Locator.tag("output"))
      .toHaveText("B · Size: 3 · Jobs/s: 40 · Range: No interval")
      .click("Reset")
      .expect(Locator.tag("output"))
      .toHaveText("A · Size: 2 · Jobs/s: 30 · Range: 10 to 50")
  }).pipe(Effect.scoped, Effect.runSync)
})

test("a single point and opposite finite endpoints keep usable coordinates", async () => {
  const block = ScatterBlockSchema.make({
    ...scatter,
    points: [
      {
        label: "Test",
        x: 0,
        y: 0,
        interval: { low: -Number.MAX_VALUE, high: Number.MAX_VALUE }
      }
    ]
  })
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(ScatterView, { block })
  )
  expect(html).toContain("left:50%;bottom:50%")
  expect(html).not.toContain("NaN")
  expect(html).not.toContain("Infinity")
})

test("connected dots share one scale and distinguish percentage points from growth", async () => {
  const block = ConnectedBlockSchema.make({
    title: "Checkout",
    ariaLabel: "Share completing checkout",
    beforeLabel: "Original",
    afterLabel: "Revision",
    unit: "%",
    rows: [
      { label: "Phone", before: 80, after: 90 },
      { label: "Desktop", before: 85, after: 85 }
    ]
  })
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(ConnectedView, { block })
  )
  expect(auditMarkup(html)).toEqual([])
  expect(html).toContain("+10 percentage points")
  expect(html).toContain("0 percentage points")
  const window = new Window()
  try {
    const page = new window.DOMParser().parseFromString(html, "text/html")
    expect(
      [...page.querySelectorAll("circle")].map((point) =>
        point.getAttribute("cx")
      )
    ).toEqual(["0%", "100%", "50%", "50%"])
  } finally {
    window.close()
  }
})

test("a request starts from the trace origin and touching endpoints do not overlap", async () => {
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(RequestsView, { block: requests })
  )
  expect(auditMarkup(html)).toEqual([])
  const window = new Window()
  try {
    const page = new window.DOMParser().parseFromString(html, "text/html")
    const bars = page.querySelectorAll("rect")
    expect(bars[2]?.getAttribute("x")).toBe("35%")
    expect(bars[2]?.getAttribute("width")).toBe("65%")
  } finally {
    window.close()
  }
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(RequestsView, { block: requests })
    scene
      .click(HtmlLocator.role("button", { name: /Prices/ }))
      .expect(Locator.text("Prices overlapped with Image for 180 ms."))
      .toExist()
      .click(HtmlLocator.role("button", { name: /Page/ }))
      .expect(Locator.text("Page had no overlap."))
      .toExist()
      .click("Reset")
      .expect(Locator.text("Page had no overlap.", { exact: false }))
      .toBeAbsent()
  }).pipe(Effect.scoped, Effect.runSync)
})

test("a zero-length request overlaps at its timestamp when strictly inside or simultaneous, not at touching endpoints", () => {
  const block = RequestsBlockSchema.make({
    title: "Instant events",
    ariaLabel: "Zero-length request timing",
    unit: "ms",
    requests: [
      { label: "Start", start: 0, end: 0 },
      { label: "Long", start: 0, end: 10 },
      { label: "Ping", start: 5, end: 5 },
      { label: "Echo", start: 5, end: 5 },
      { label: "End", start: 10, end: 10 }
    ]
  })
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(RequestsView, { block })
    scene
      .click(HtmlLocator.role("button", { name: /Ping/ }))
      .expect(Locator.text("Ping overlapped with Long at 5 ms · Echo at 5 ms."))
      .toExist()
      .click(HtmlLocator.role("button", { name: /Long/ }))
      .expect(Locator.text("Long overlapped with Ping at 5 ms · Echo at 5 ms."))
      .toExist()
      .click(HtmlLocator.role("button", { name: /Start/ }))
      .expect(Locator.text("Start had no overlap."))
      .toExist()
      .click(HtmlLocator.role("button", { name: /End/ }))
      .expect(Locator.text("End had no overlap."))
      .toExist()
  }).pipe(Effect.scoped, Effect.runSync)
})

test("selecting a bar in either chart updates its peer and the handoff, then Reset restores the initial ID", () =>
  Effect.gen(function* () {
    const page = yield* HtmlPlay.make(LinkedView, { block: linked })
    const free = HtmlLocator.role("button", { name: "Free: Price €0" })
    const missing = HtmlLocator.role("button", { name: "Free: Days No value" })
    const priority = HtmlLocator.role("button", { name: "Priority: Days 2" })
    yield* page.expect(priority).toHaveAttribute("aria-pressed", "true")
    yield* page.click(free)
    yield* page.expect(missing).toHaveAttribute("aria-pressed", "true")
    yield* page.expect(priority).toHaveAttribute("aria-pressed", "false")
    yield* page
      .expect(Locator.text("Free · Price: €0 · Days: No value"))
      .toExist()
    yield* page.click("Copy current scenario")
    yield* page
      .expect(HtmlLocator.role("textbox", { name: "Current scenario" }))
      .toHaveValue("Shipping\nFree · Price: €0 · Days: No value")
    yield* page.click(priority)
    yield* page.expect(free).toHaveAttribute("aria-pressed", "false")
    yield* page.expect(Locator.text("Priority · Price: €8 · Days: 2")).toExist()
    yield* page.click(missing)
    yield* page.click("Reset")
    yield* page.expect(priority).toHaveAttribute("aria-pressed", "true")
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(TestHost.layer(), TestClock.layer())),
    Effect.runPromise
  ))
