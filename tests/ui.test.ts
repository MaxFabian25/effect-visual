import { HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { auditMarkup } from "effect-ui-extra/a11y"
import { Window } from "happy-dom"
import {
  ChartBlockSchema,
  CompareBlockSchema,
  FsmBlockSchema,
  GraphBlockSchema,
  PanelBlockSchema,
  PlaygroundBlockSchema,
  PlaygroundRangeControlSchema,
  PlaygroundSelectControlSchema,
  PlaygroundToggleControlSchema,
  PrWorkbenchBlockSchema,
  SequenceBlockSchema,
  StepperBlockSchema
} from "../src/schema/blocks.js"
import type { VisualDocument } from "../src/schema/index.js"
import { VisualApp } from "../src/ui/App.js"
import { ChartView } from "../src/ui/ChartView.js"
import { CompareView } from "../src/ui/CompareView.js"
import { FsmView } from "../src/ui/FsmView.js"
import { GraphView } from "../src/ui/GraphView.js"
import { PlaygroundView } from "../src/ui/PlaygroundView.js"
import { PrWorkbenchView } from "../src/ui/PrWorkbenchView.js"
import { SequenceView } from "../src/ui/SequenceView.js"
import { StepperView } from "../src/ui/StepperView.js"

const playLayer = Layer.mergeAll(TestHost.layer(), TestClock.layer())

const graphBlock = GraphBlockSchema.make({
  title: "Service Topology",
  subtitle: "Request path and blast radius",
  ariaLabel: "Service topology graph",
  groups: [
    { id: "edge", label: "Edge" },
    { id: "core", label: "Core" }
  ],
  nodes: [
    {
      id: "gw",
      label: "Gateway",
      sub: "HTTP",
      group: "edge",
      tone: "accent",
      path: "src/gateway.ts",
      desc: "Terminates TLS and routes traffic."
    },
    {
      id: "api",
      label: "API",
      sub: "Effect",
      group: "core",
      path: "src/api.ts",
      desc: "Handles business logic."
    },
    {
      id: "db",
      label: "Postgres",
      group: "core",
      tone: "ok",
      desc: "Primary datastore."
    }
  ],
  edges: [
    { from: "gw", to: "api", label: "RPC" },
    { from: "api", to: "db", label: "SQL", style: "dashed" }
  ],
  badges: [{ label: "3 nodes", tone: "accent" }]
})

const sequenceBlock = SequenceBlockSchema.make({
  title: "Checkout Flow",
  ariaLabel: "Checkout sequence diagram",
  actors: [
    { id: "client", label: "Client" },
    { id: "server", label: "Server" }
  ],
  steps: [
    {
      from: "client",
      to: "server",
      label: "POST /checkout",
      kind: "sync",
      detail: "Submit order 42."
    },
    {
      from: "server",
      to: "client",
      label: "200 OK",
      kind: "return",
      detail: "Confirm the order."
    }
  ]
})

const fsmBlock = FsmBlockSchema.make({
  title: "Order State Machine",
  ariaLabel: "Order state machine diagram",
  initial: "draft",
  states: [
    { id: "draft", label: "Draft", desc: "Being edited" },
    { id: "paid", label: "Paid", tone: "ok", desc: "Payment captured" }
  ],
  transitions: [
    {
      from: "draft",
      to: "paid",
      event: "PAY",
      guard: "validCard",
      action: "Capture funds"
    },
    { from: "paid", to: "draft", event: "REFUND", action: "Return funds" }
  ]
})

const chartBlock = ChartBlockSchema.make({
  title: "Latency Distribution",
  ariaLabel: "Latency bar chart",
  chartType: "bar",
  unit: "ms",
  categories: ["p50", "p95", "p99"],
  series: [{ name: "API", values: [12, 42, 88] }],
  referenceLine: { value: 50, label: "SLO" }
})

const playgroundBlock = PlaygroundBlockSchema.make({
  title: "Capacity Model",
  subtitle: "Interactive throughput estimator",
  controls: [
    PlaygroundRangeControlSchema.make({
      id: "workers",
      label: "Workers",
      min: 1,
      max: 16,
      step: 1,
      value: 4,
      unit: "pods"
    }),
    PlaygroundToggleControlSchema.make({
      id: "cache",
      label: "Enable cache",
      value: false
    }),
    PlaygroundSelectControlSchema.make({
      id: "tier",
      label: "Instance tier",
      options: [
        { label: "Small (1x)", value: 1 },
        { label: "Large (2x)", value: 2 }
      ]
    })
  ],
  presets: [
    { label: "Baseline", values: { workers: 4, cache: false, tier: 1 } },
    { label: "Burst", values: { workers: 12, cache: true, tier: 2 } }
  ],
  outputs: [
    {
      id: "rps",
      label: "Throughput",
      expr: "workers * tier * (cache ? 200 : 100)",
      unit: "req/s"
    },
    {
      id: "delta",
      label: "Gain vs baseline",
      expr: "workers * tier * (cache ? 200 : 100) - 400",
      unit: "req/s",
      format: "delta"
    }
  ],
  chart: {
    ariaLabel: "Capacity comparison chart",
    chartType: "bar",
    unit: "req/s",
    categories: ["Baseline", "Current"],
    series: [
      {
        name: "RPS",
        values: [400, "workers * tier * (cache ? 200 : 100)"]
      }
    ],
    referenceLine: { value: "1000", label: "Target" }
  }
})

const compareBlock = CompareBlockSchema.make({
  title: "Compiler Benchmark",
  beforeLabel: "Before",
  afterLabel: "After",
  rows: [
    {
      label: "Build time",
      before: 1200,
      after: 450,
      unit: "ms",
      higherIsBetter: false
    },
    {
      label: "Throughput",
      before: 100,
      after: 240,
      unit: "ops/s",
      higherIsBetter: true
    }
  ]
})

const stepperBlock = StepperBlockSchema.make({
  title: "Migration Steps",
  steps: [
    {
      id: "s1",
      label: "Install",
      summary: "Add dependencies to package.json.",
      code: "const x: number = 42\n// comment",
      lang: "ts",
      callout: { tone: "info", title: "Note", text: "Requires Bun 1.4+." }
    },
    {
      id: "s2",
      label: "Verify",
      summary: "Run the test suite.",
      code: "bun test",
      lang: "sh"
    }
  ]
})

const panelBlock = PanelBlockSchema.make({
  title: "Architecture Notes",
  subtitle: "Key invariants",
  badges: [{ label: "Strict", tone: "ok" }],
  paragraphs: ["All views are pure @effect/ui components."],
  code: "export const ok = true",
  lang: "ts",
  callout: { tone: "ok", title: "Safe", text: "Zero innerHTML usage." },
  checklist: ["Schema validated", "WCAG audited"]
})

const prWorkbenchBlock = PrWorkbenchBlockSchema.make({
  title: "feat: add visual engine",
  subtitle: "PR #42",
  author: "maxfa",
  branch: "feat/visual-engine",
  url: "https://github.com/MaxFabian25/effect-visual/pull/42",
  summary: ["Adds 9 interactive visual blocks", "Zero innerHTML"],
  graph: {
    nodes: [
      { id: "a", label: "src/app.ts" },
      { id: "b", label: "tests/app.test.ts" }
    ],
    edges: [{ from: "b", to: "a", label: "tests" }]
  },
  files: [
    {
      filename: "src/app.ts",
      category: "core",
      status: "modified",
      additions: 2,
      deletions: 1,
      note: "Core entry update",
      patch: [
        "@@ -1,2 +1,3 @@",
        ' import { Effect } from "effect"',
        "-export const v = 1",
        "+export const v = 2",
        "+export const ok = true"
      ].join("\n"),
      comments: [
        {
          line: 2,
          side: "new",
          author: "reviewer",
          text: "Clean bump."
        }
      ]
    },
    {
      filename: "tests/app.test.ts",
      category: "tests",
      status: "added",
      additions: 1,
      deletions: 0,
      patch: "@@ -0,0 +1,1 @@\n+export const tested = true"
    },
    {
      filename: "bun.lock",
      category: "mechanical",
      status: "modified",
      additions: 1,
      deletions: 1,
      patch: "@@ -1,1 +1,1 @@\n-old\n+new"
    }
  ],
  checklist: ["All tests green", "No unsafe HTML"]
})

const fullDoc: VisualDocument = {
  title: "Nine kinds of block",
  style: "nova",
  mode: "standalone",
  blocks: [
    graphBlock,
    sequenceBlock,
    fsmBlock,
    chartBlock,
    playgroundBlock,
    compareBlock,
    stepperBlock,
    panelBlock,
    prWorkbenchBlock
  ]
}

describe("VisualApp SSR and accessibility", () => {
  test("the standalone page introduces its evidence even without chat", async () => {
    const context = {
      source: "Timings <sample> & notes",
      date: "15 May 2026",
      conclusion: "The 99th percentile was 88 ms.",
      limits: "One short test run."
    }
    const doc = {
      title: "How long did it take?",
      subtitle: "API measurements",
      blocks: [chartBlock]
    }
    const render = async (input: VisualDocument) => {
      const rendered = await Effect.runPromise(
        HtmlServer.renderToHtml(VisualApp, { doc: input })
      )
      expect(auditMarkup(rendered.html)).toEqual([])
      const win = new Window()
      try {
        const page = new win.DOMParser().parseFromString(
          rendered.html,
          "text/html"
        )
        return {
          title: page.querySelector("h1")?.textContent,
          body: page.body.textContent,
          table: page.querySelector("table")?.textContent
        }
      } finally {
        win.close()
      }
    }
    const file = await render({ ...doc, context, mode: "standalone" })
    const inline = await render({ ...doc, context, mode: "t3" })
    expect(file.title).toBe(doc.title)
    expect(file.body).toContain(doc.subtitle)
    for (const value of Object.values(context)) {
      expect(file.body).toContain(value)
    }
    expect(inline.body).toContain(doc.title)
    expect(inline.body).toContain(context.conclusion)
    expect(inline.table).toContain("88 ms")
    expect(file.table).toEqual(inline.table)
    const legacy = await render({ ...doc, mode: "standalone" })
    expect(legacy.title).toBe(doc.title)
    expect(legacy.body).toContain(doc.subtitle)
    expect(legacy.body).not.toContain("Source:")
  })

  test("renders nine kinds of block with zero auditMarkup violations", async () => {
    const rendered = await Effect.runPromise(
      HtmlServer.renderToHtml(VisualApp, { doc: fullDoc })
    )

    const violations = auditMarkup(rendered.html)
    expect(violations).toEqual([])

    const win = new Window()
    const parsed = new win.DOMParser().parseFromString(
      rendered.html,
      "text/html"
    )

    const root = parsed.querySelector('.ev-root[data-ev-mounted="true"]')
    expect(root).not.toBeNull()
    expect(root?.getAttribute("data-style")).toBe("nova")

    const svgs = parsed.querySelectorAll("svg")
    expect(svgs.length).toBeGreaterThanOrEqual(5)
    for (const svg of svgs) {
      expect(svg.getAttribute("role")).toBe("img")
      const label = (svg.getAttribute("aria-label") ?? "").trim()
      expect(label.length).toBeGreaterThan(0)
    }

    const toggle = [...parsed.querySelectorAll("button")].find(
      (button) => button.textContent === "Enable cache"
    )
    expect(toggle?.getAttribute("aria-pressed")).toBe("false")
    expect(parsed.querySelector("table.ev-table caption")?.textContent).toBe(
      chartBlock.ariaLabel
    )
    expect(
      parsed.querySelector("table.ev-table th[scope=row]")?.textContent
    ).toBe(chartBlock.categories[0])
  })
})

describe("Interactive MVU components", () => {
  test("visible choices keep the reason in sync and reset without presets", () => {
    const block = PlaygroundBlockSchema.make({
      title: "Where does the extra hour help?",
      controls: [
        PlaygroundSelectControlSchema.make({
          id: "move",
          label: "Move to",
          display: "radio",
          options: [
            { label: "Monday", value: 1 },
            { label: "Wednesday", value: 2 }
          ]
        })
      ],
      outputs: [
        {
          id: "covered",
          label: "Days covered",
          expr: "move == 1 ? 3 : 4",
          unit: "of 5"
        }
      ],
      feedback: [
        { when: "covered == 3", text: "Monday is still short." },
        { when: "covered == 4", text: "Wednesday is covered." }
      ],
      chart: {
        ariaLabel: "Current and trial hours",
        chartType: "hbar",
        unit: "h",
        categories: ["Mon", "Wed"],
        series: [
          { name: "Original", values: [2, 3] },
          { name: "Trial", values: ["2 + (move == 1)", "3 + (move == 2)"] }
        ],
        referenceLine: { label: "Target", value: 4 }
      }
    })
    return Effect.gen(function* () {
      const s = yield* HtmlPlay.make(PlaygroundView, { block })
      const mon = HtmlLocator.role("radio", { name: "Monday" })
      const wed = HtmlLocator.role("radio", { name: "Wednesday" })
      yield* s
        .expect(HtmlLocator.role("radiogroup", { name: "Move to" }))
        .toExist()
      yield* s.expect(mon).toHaveAttribute("aria-checked", "true")
      yield* s.expect(Locator.text("Monday is still short.")).toExist()
      yield* s.click(
        HtmlLocator.role("button", { name: "Mon: Original 2 h · Trial 3 h" })
      )
      yield* s
        .expect(
          Locator.text("Mon vs 4 h: Original 2 h below · Trial 1 h below")
        )
        .toExist()
      yield* s.keydown(mon, "ArrowRight")
      yield* s.expect(wed).toHaveAttribute("aria-checked", "true")
      yield* s.expect(Locator.text("4 of 5")).toExist()
      yield* s.expect(Locator.text("Wednesday is covered.")).toExist()
      yield* s
        .expect(
          Locator.text("Mon vs 4 h: Original 2 h below · Trial 2 h below")
        )
        .toExist()
      yield* s.click(HtmlLocator.role("button", { name: "Reset" }))
      yield* s.expect(mon).toHaveAttribute("aria-checked", "true")
      yield* s.expect(Locator.text("3 of 5")).toExist()
      yield* s.expect(Locator.text("Monday is still short.")).toExist()
    }).pipe(Effect.scoped, Effect.provide(playLayer), Effect.runPromise)
  })

  test("a broken formula cannot turn into a plausible measured zero", async () => {
    const block = PlaygroundBlockSchema.make({
      title: "Travel time",
      controls: [],
      outputs: [],
      chart: {
        ariaLabel: "Journey times",
        chartType: "hbar",
        categories: ["A", "B"],
        series: [{ name: "Minutes", values: [0, "missing + 1"] }]
      }
    })
    const rendered = await Effect.runPromise(
      HtmlServer.renderToHtml(PlaygroundView, { block })
    )
    expect(rendered.html).toContain(
      "The chart needs a valid number for each calculation."
    )
    expect(rendered.html).not.toContain("ev-chart-box")
  })

  test("a missing observation differs from zero in the plot, inspection and table", async () => {
    const block = ChartBlockSchema.make({
      title: "Readings",
      ariaLabel: "Two measurements",
      chartType: "hbar",
      categories: ["Day", "Day"],
      series: [
        { name: "East", values: [0, 4] },
        { name: "West", values: [2] }
      ]
    })
    const rendered = await Effect.runPromise(
      HtmlServer.renderToHtml(ChartView, { block })
    )
    const win = new Window()
    try {
      const page = new win.DOMParser().parseFromString(
        rendered.html,
        "text/html"
      )
      expect(
        [...page.querySelectorAll("tbody td")].map((cell) => cell.textContent)
      ).toEqual(["0", "2", "4", "No value"])
      expect(page.querySelector(".ev-bars")?.textContent).toContain("No value")
      expect(page.querySelectorAll(".ev-bars rect")).toHaveLength(2)
    } finally {
      win.close()
    }
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChartView, { block })
      s.click(
        HtmlLocator.role("button", { name: "Day: East 4 · West No value" })
      )
        .expect(Locator.text("Day: East 4 · West No value"))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("CompareView toggles side-by-side and overlay modes", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(CompareView, { block: compareBlock })
      s.expect(HtmlLocator.role("button", { name: "Side-by-side" }))
        .toHaveAttribute("aria-pressed", "true")
        .click(HtmlLocator.role("button", { name: "Overlay" }))
        .expect(HtmlLocator.role("button", { name: "Overlay" }))
        .toHaveAttribute("aria-pressed", "true")
        .expect(HtmlLocator.role("button", { name: "Before" }))
        .toHaveAttribute("aria-pressed", "false")
        .click(HtmlLocator.role("button", { name: "Before" }))
        .expect(HtmlLocator.role("button", { name: "Before" }))
        .toHaveAttribute("aria-pressed", "true")
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("the walkthrough keeps the whole explanation visible as the reader moves their place", () => {
    return Effect.gen(function* () {
      const s = yield* HtmlPlay.make(StepperView, { block: stepperBlock })
      const first = HtmlLocator.role("radio", { name: "1. Install" })
      const last = HtmlLocator.role("radio", { name: "2. Verify" })
      yield* s
        .expect(Locator.text("Add dependencies to package.json."))
        .toExist()
      yield* s.expect(Locator.text("Run the test suite.")).toExist()
      yield* s.expect(Locator.text("bun test")).toExist()
      yield* s.click(last)
      yield* s.expect(last).toHaveAttribute("aria-checked", "true")
      yield* s.expect(Locator.text("Note")).toExist()
      yield* s
        .expect(Locator.text("Add dependencies to package.json."))
        .toExist()
      yield* s.keydown(last, "ArrowUp")
      yield* s.expect(first).toHaveAttribute("aria-checked", "true")
      yield* s.expect(first).toBeFocused()
      yield* s.expect(Locator.text("bun test")).toExist()
    }).pipe(Effect.scoped, Effect.provide(playLayer), Effect.runPromise)
  })

  test("PlaygroundView defaults Select without value and updates KPIs on toggle", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PlaygroundView, {
        block: playgroundBlock
      })
      s.expect(HtmlLocator.label("Instance tier"))
        .toHaveValue("1")
        .expect(Locator.text("400 req/s"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Enable cache" }))
        .expect(HtmlLocator.role("button", { name: "Enable cache" }))
        .toHaveAttribute("aria-pressed", "true")
        .expect(Locator.text("800 req/s"))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("GraphView selects node for blast radius and cycles layout", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GraphView, { block: graphBlock })
      s.expect(Locator.text("Primary datastore."))
        .toExist()
        .expect(Locator.text("src/gateway.ts"))
        .toExist()
        .expect(Locator.text("Handles business logic."))
        .toExist()
        .click(HtmlLocator.role("button", { name: "API" }))
        .expect(Locator.text("Upstream: 1"))
        .toExist()
        .expect(Locator.text("Downstream: 1"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Layout: Auto" }))
        .expect(HtmlLocator.role("button", { name: "Layout: Vertical" }))
        .toExist()
        .expect(Locator.text("Terminates TLS and routes traffic."))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("GraphView exposes optional node ariaLabel and renders toned edge strokes", async () => {
    const tonedBlock = GraphBlockSchema.make({
      title: "Decision Map",
      ariaLabel: "Decision map graph",
      nodes: [
        {
          id: "n1",
          label: "Root goal",
          ariaLabel: "Root goal (n1, Goal)",
          tone: "default"
        },
        {
          id: "n2",
          label: "Should bonus s…",
          ariaLabel: "Should bonus sit in COGS? (n2, Ask · Blocked)",
          sub: "n2 · Ask · Blocked",
          tone: "danger",
          desc: "Should bonus sit in COGS?"
        }
      ],
      edges: [{ from: "n1", to: "n2", tone: "danger", style: "dashed" }]
    })

    const rendered = await Effect.runPromise(
      HtmlServer.renderToHtml(GraphView, { block: tonedBlock })
    )
    expect(auditMarkup(rendered.html)).toEqual([])
    const win = new Window()
    try {
      const page = new win.DOMParser().parseFromString(
        rendered.html,
        "text/html"
      )
      const edgePath = page.querySelector('svg path[stroke="var(--ev-danger)"]')
      expect(edgePath).not.toBeNull()
      expect(edgePath?.getAttribute("stroke-dasharray")).toBe("5 4")
      const markerRef = edgePath?.getAttribute("marker-end") ?? ""
      const markerId = markerRef.replace(/^url\(#|\)$/gu, "")
      expect(markerId.length).toBeGreaterThan(0)
      const markerPath = page.querySelector(`marker[id="${markerId}"] path`)
      expect(markerPath?.getAttribute("fill")).toBe("var(--ev-danger)")

      const buttons = [...page.querySelectorAll("button.ev-node")]
      const blockedButton = buttons.find(
        (b) => b.textContent === "Should bonus s…"
      )
      expect(blockedButton?.getAttribute("aria-label")).toBe(
        "Should bonus sit in COGS? (n2, Ask · Blocked)"
      )
    } finally {
      win.close()
    }

    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GraphView, { block: tonedBlock })
      s.click(
        HtmlLocator.role("button", {
          name: "Should bonus sit in COGS? (n2, Ask · Blocked)"
        })
      )
        .expect(Locator.text("Upstream: 1"))
        .toExist()
        .expect(Locator.text("Downstream: 0"))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("a sequence starts complete and keeps both messages readable while tracing a step", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(SequenceView, { block: sequenceBlock })
      const send = HtmlLocator.role("button", { name: "1. POST /checkout" })
      const reply = HtmlLocator.role("button", { name: "2. 200 OK" })
      s.expect(Locator.text("Confirm the order."))
        .toExist()
        .expect(Locator.text("Submit order 42."))
        .toExist()
        .click(send)
        .expect(send)
        .toHaveAttribute("aria-pressed", "true")
        .expect(Locator.text("Confirm the order."))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Next" }))
        .expect(reply)
        .toHaveAttribute("aria-pressed", "true")
        .expect(Locator.text("Submit order 42."))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Reset" }))
        .expect(reply)
        .toHaveAttribute("aria-pressed", "false")
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("every state and transition is explained before and after a simulated payment", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(FsmView, { block: fsmBlock })
      s.expect(Locator.text("Payment captured"))
        .toExist()
        .expect(Locator.text("PAY if validCard → Paid"))
        .toExist()
        .expect(Locator.text("Capture funds"))
        .toExist()
        .expect(Locator.text("Return funds"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "PAY" }))
        .expect(Locator.text("State: Paid"))
        .toExist()
        .expect(Locator.text("Being edited"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Undo" }))
        .expect(Locator.text("State: Draft"))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test.each([
    ["to the same state", ["a", "b", "c", "d"], ["bb", "bb", "bb"]],
    [
      "both ways",
      ["a", "b", "c", "d", "e", "f"],
      ["ef", "ef", "ef", "fe", "fe", "fe"]
    ]
  ])(
    "the drawing holds the number of every repeated transition %s",
    async (_, states, transitions) => {
      const { html } = await Effect.runPromise(
        HtmlServer.renderToHtml(FsmView, {
          block: FsmBlockSchema.make({
            title: "Retry",
            ariaLabel: "Retry state machine",
            initial: "a",
            states: states.map((id) => ({ id, label: id })),
            transitions: transitions.map((pair, i) => ({
              from: pair.charAt(0),
              to: pair.charAt(1),
              event: `EVENT ${String(i)}`
            }))
          })
        })
      )
      const win = new Window()
      const doc = new win.DOMParser().parseFromString(html, "text/html")
      const [, top = 0, , height = 0] = (
        doc.querySelector("svg")?.getAttribute("viewBox") ?? ""
      )
        .split(" ")
        .map(Number)
      const numbers = [...doc.querySelectorAll('svg circle[r="14"]')].map(
        (el) => Number(el.getAttribute("cy"))
      )
      win.close()
      expect(numbers).toHaveLength(transitions.length)
      expect(Math.min(...numbers) - 14).toBeGreaterThan(top)
      expect(Math.max(...numbers) + 14).toBeLessThan(top + height)
    }
  )

  test("PrWorkbenchView filters files, switches diff mode, and tracks reviewed count", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PrWorkbenchView, {
        block: prWorkbenchBlock
      })
      s.expect(Locator.text("0 / 3 reviewed"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Split" }))
        .expect(HtmlLocator.role("button", { name: "Split" }))
        .toHaveAttribute("aria-pressed", "true")
        .expect(Locator.className("ev-diff-split-col"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Tests (1)" }))
        .expect(HtmlLocator.role("button", { name: "Tests (1)" }))
        .toHaveAttribute("aria-pressed", "true")
        .expect(
          HtmlLocator.role("checkbox", { name: "Mark src/app.ts as reviewed" })
        )
        .toBeAbsent()
        .click(
          HtmlLocator.role("checkbox", {
            name: "Mark tests/app.test.ts as reviewed"
          })
        )
        .expect(Locator.text("1 / 3 reviewed"))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("the workbench shows a comment that has no line in the diff, in both views", () => {
    const block = PrWorkbenchBlockSchema.make({
      title: "One file",
      files: [
        {
          filename: "src/app.ts",
          category: "core",
          status: "modified",
          additions: 1,
          deletions: 1,
          patch: "@@ -1,1 +1,1 @@\n-old\n+new",
          comments: [
            { line: 40, side: "new", text: "Outside the patch." },
            { side: "new", text: "On the whole file." }
          ]
        }
      ]
    })
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PrWorkbenchView, { block })
      s.expect(Locator.text("1 file")).toExist()
      for (const view of ["Unified", "Split"])
        s.click(HtmlLocator.role("button", { name: view }))
          .expect(Locator.text("Comments without a line in this diff"))
          .toExist()
          .expect(Locator.text("Outside the patch."))
          .toExist()
          .expect(Locator.text("On the whole file."))
          .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("VisualApp standalone controls update style and color scheme", () => {
    const minimalStandalone: VisualDocument = {
      title: "Standalone",
      style: "nova",
      mode: "standalone",
      blocks: [
        PanelBlockSchema.make({
          title: "Hello",
          paragraphs: ["World"]
        })
      ]
    }

    return Effect.gen(function* () {
      const s = yield* HtmlPlay.make(VisualApp, { doc: minimalStandalone })
      const trigger = HtmlLocator.role("button", { name: "Appearance" })
      yield* s.click(trigger)
      yield* s.expect(trigger).toHaveAttribute("aria-expanded", "true")
      for (const name of ["Maia", "Dark"]) {
        const choice = HtmlLocator.role("button", { name })
        yield* s.click(choice)
        yield* s.expect(choice).toHaveAttribute("aria-pressed", "true")
      }
      yield* s.expect(Locator.attr("data-style", "maia")).toExist()
      yield* s.expect(Locator.attr("data-color-scheme", "dark")).toExist()
      yield* s.click(trigger)
      yield* s.expect(trigger).toHaveAttribute("aria-expanded", "false")
    }).pipe(Effect.scoped, Effect.provide(playLayer), Effect.runPromise)
  })

  test("PrWorkbenchView diff cache distinguishes same-length patches differing past char 64", async () => {
    const pad = " ".repeat(70)
    const patch1 = `@@ -1,2 +1,2 @@\n ${pad}\n-  "version": "1.2.3"\n+  "version": "1.2.4"`
    const patch2 = `@@ -1,2 +1,2 @@\n ${pad}\n-  "version": "1.2.3"\n+  "version": "1.2.9"`
    expect(patch1.length).toBe(patch2.length)
    expect(patch1.slice(0, 64)).toBe(patch2.slice(0, 64))

    const stackedDoc: VisualDocument = {
      title: "Stacked PRs",
      blocks: [
        PrWorkbenchBlockSchema.make({
          title: "PR One",
          files: [
            {
              filename: "package.json",
              category: "core",
              status: "modified",
              additions: 1,
              deletions: 1,
              patch: patch1
            }
          ]
        }),
        PrWorkbenchBlockSchema.make({
          title: "PR Two",
          files: [
            {
              filename: "package.json",
              category: "core",
              status: "modified",
              additions: 1,
              deletions: 1,
              patch: patch2
            }
          ]
        })
      ]
    }

    const rendered = await Effect.runPromise(
      HtmlServer.renderToHtml(VisualApp, { doc: stackedDoc })
    )
    expect(rendered.html).toContain("1.2.4")
    expect(rendered.html).toContain("1.2.9")
  })
})
