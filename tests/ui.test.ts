import { HtmlServer } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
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
import { CompareView } from "../src/ui/CompareView.js"
import { GraphView } from "../src/ui/GraphView.js"
import { PlaygroundView } from "../src/ui/PlaygroundView.js"
import { PrWorkbenchView } from "../src/ui/PrWorkbenchView.js"
import { StepperView } from "../src/ui/StepperView.js"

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
    { from: "client", to: "server", label: "POST /checkout", kind: "sync" },
    { from: "server", to: "client", label: "200 OK", kind: "return" }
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
  transitions: [{ from: "draft", to: "paid", event: "PAY", guard: "validCard" }]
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
  title: "All Blocks Smoke Test",
  subtitle: "Covers every visual block type",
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
  test("renders all 9 block types with zero auditMarkup violations", async () => {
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

    const toggleBtn = parsed.querySelector("button[aria-labelledby]")
    expect(toggleBtn).not.toBeNull()
    const labelledBy = toggleBtn?.getAttribute("aria-labelledby") ?? ""
    expect(labelledBy.length).toBeGreaterThan(0)
    const labelEl = parsed.getElementById(labelledBy)
    expect(labelEl).not.toBeNull()
    expect(labelEl?.textContent).toBe("Enable cache")
  })
})

describe("Interactive MVU components", () => {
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

  test("StepperView navigates steps via buttons and keyboard", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StepperView, { block: stepperBlock })
      s.expect(HtmlLocator.role("tab", { name: "1. Install" }))
        .toHaveAttribute("aria-selected", "true")
        .click(HtmlLocator.role("button", { name: "Next" }))
        .expect(HtmlLocator.role("tab", { name: "2. Verify" }))
        .toHaveAttribute("aria-selected", "true")
        .keydown(HtmlLocator.role("tab", { name: "2. Verify" }), "Home")
        .expect(HtmlLocator.role("tab", { name: "1. Install" }))
        .toHaveAttribute("aria-selected", "true")
    }).pipe(Effect.scoped, Effect.runSync)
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
        .expect(Locator.text("800 req/s"))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

  test("GraphView selects node for blast radius and cycles layout", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GraphView, { block: graphBlock })
      s.click(HtmlLocator.role("button", { name: "API" }))
        .expect(Locator.text("Upstream: 1"))
        .toExist()
        .expect(Locator.text("Downstream: 1"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Layout: Auto" }))
        .expect(HtmlLocator.role("button", { name: "Layout: Vertical" }))
        .toExist()
    }).pipe(Effect.scoped, Effect.runSync)
  })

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
        .click(HtmlLocator.role("button", { name: "Tests (1)" }))
        .expect(HtmlLocator.role("button", { name: "Tests (1)" }))
        .toHaveAttribute("aria-pressed", "true")
        .click(
          HtmlLocator.role("checkbox", {
            name: "Mark tests/app.test.ts as reviewed"
          })
        )
        .expect(Locator.text("1 / 3 reviewed"))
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

    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VisualApp, { doc: minimalStandalone })
      s.click(HtmlLocator.role("button", { name: "Maia" }))
        .expect(HtmlLocator.role("button", { name: "Maia" }))
        .toHaveAttribute("aria-pressed", "true")
        .click(HtmlLocator.role("button", { name: "Dark" }))
        .expect(HtmlLocator.role("button", { name: "Dark" }))
        .toHaveAttribute("aria-pressed", "true")
    }).pipe(Effect.scoped, Effect.runSync)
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
