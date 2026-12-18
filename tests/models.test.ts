import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Predicate } from "effect"
import { BrakingSchema } from "../src/models/braking.js"
import { GearsSchema } from "../src/models/gears.js"
import { LookupSchema } from "../src/models/lookup.js"
import { SavingsSchema } from "../src/models/savings.js"
import { ThresholdSchema } from "../src/models/threshold.js"
import { TimeoutSchema } from "../src/models/timeout.js"
import { WingSchema } from "../src/models/wing.js"
import {
  compileVisualDocument,
  safeJsonForScript
} from "../src/compiler/build.js"
import { checkHtmlFile, checkStaticHtml } from "../src/compiler/check.js"

const road = {
  model: BrakingSchema.make({
    startsKmh: [72, 90],
    reactionS: 1,
    brakingMps2: 10
  })
}
const counter = { model: TimeoutSchema.make({ initial: 5, add: 2 }) }

const tanks = ThresholdSchema.make({
  question: "Can the tanks hold enough water?",
  unit: "L",
  direction: "atLeast",
  limit: 0.3,
  cases: [
    { label: "Tank A", value: 0 },
    { label: "Tank B", value: 0.4 }
  ],
  date: "18 December 2026",
  source: "Illustrative tanks",
  limits: "Both start empty."
})

test("the input and the generated document embed author text as data", async () => {
  const question = "</script><p>Above the limit?</p>"
  const { html, doc } = await Effect.runPromise(
    compileVisualDocument({ model: { ...tanks, question } })
  )
  expect(doc.title).toBe(question)
  expect(html).not.toContain(question)
  expect(checkStaticHtml(html)).toEqual([])
})

test.skipIf(Bun.which("agent-browser") === null)(
  "drawings stay readable on a shared page, including ties and changed inputs",
  async () => {
    const sources = [
      road.model,
      BrakingSchema.make({ ...road.model, startsKmh: [72, 81] }),
      BrakingSchema.make({ ...road.model, startsKmh: [72, 72] }),
      BrakingSchema.make({ ...road.model, startsKmh: [36, 90] }),
      counter.model,
      SavingsSchema.make({ yearly: 100, lump: 420, ratePercent: 10 }),
      SavingsSchema.make({ yearly: 100, lump: 400, ratePercent: 0 }),
      LookupSchema.make({ target: "Peach" }),
      GearsSchema.make({
        driverTeeth: 20,
        drivenTeeth: 40,
        inputRpm: 120,
        inputTorqueNm: 2
      }),
      WingSchema.make({ angleDeg: -8 }),
      tanks
    ]
    const docs = await Effect.runPromise(
      Effect.forEach(sources, (model) => compileVisualDocument({ model }), {
        concurrency: 1
      })
    )
    for (const { html } of docs) expect(checkStaticHtml(html)).toEqual([])
    const gallery = await Effect.runPromise(
      compileVisualDocument({
        title: "Examples",
        blocks: docs.flatMap(({ doc }) => doc.blocks)
      })
    )
    const dir = await mkdtemp(join(tmpdir(), "ev-models-"))
    try {
      const file = join(dir, "examples.html")
      await writeFile(file, gallery.html)
      expect(
        await Effect.runPromise(checkHtmlFile(file, { browser: true }))
      ).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60000
)

test("recheck the saved output against the original inputs, including the optional trial", async () => {
  for (const mode of ["t3", "standalone"] as const) {
    for (const spec of [road, counter]) {
      const { html, doc } = await Effect.runPromise(
        compileVisualDocument(spec, { mode })
      )
      expect(checkStaticHtml(html)).toEqual([])
      expect(doc.mode).toBe(mode)
      expect(doc.blocks[0]?._tag).toBe("Figure")
      const replace = (change: object) => {
        const broken = html.replace(safeJsonForScript(doc), () =>
          safeJsonForScript({ ...doc, ...change })
        )
        expect(broken).not.toBe(html)
        expect(checkStaticHtml(broken).join("\n")).toContain("model")
      }
      replace({ context: { ...doc.context, conclusion: "At the same point." } })
      replace({ title: "Why is this different?" })
      const source = safeJsonForScript(spec)
      const script = `<script id="ev-model-json" type="application/json">${source}</script>`
      expect(html).toContain(script)
      for (const broken of [
        html.replace(script, ""),
        html.replace(source, "{}"),
        html.replace(
          source,
          safeJsonForScript(spec === counter ? road : counter)
        )
      ])
        expect(checkStaticHtml(broken).join("\n")).toContain("model")
      if (spec === counter) {
        expect(doc.blocks.some(Predicate.isTagged("Playground"))).toBe(true)
        replace({ blocks: doc.blocks.filter(Predicate.isTagged("Figure")) })
      }
      for (const change of [
        { caption: "Wrong case." },
        { equation: "5 + 2 = 9" },
        { drawing: { alt: "Missing", paths: [{ d: "M10 10H20" }] } }
      ])
        replace({
          blocks: doc.blocks.map((b) =>
            Predicate.isTagged(b, "Figure")
              ? {
                  ...b,
                  frames: b.frames.map((frame) => ({ ...frame, ...change }))
                }
              : b
          )
        })
    }
  }
})

test("a model can’t be combined with independent answers or an unrecognized unit", async () => {
  const error = await Effect.runPromise(
    Effect.flip(compileVisualDocument(road, { title: "Overridden" }))
  )
  expect(error._tag).toBe("CompileError")
  for (const input of [
    { ...road, blocks: [] },
    { ...counter, title: "Add five" },
    { model: { ...road.model, reactionMs: 1000 } },
    { model: { ...counter.model, add: -2 } },
    { model: {} }
  ]) {
    const error = await Effect.runPromise(
      Effect.flip(compileVisualDocument(input))
    )
    expect(error._tag).toBe("SpecDecodeError")
  }
})
