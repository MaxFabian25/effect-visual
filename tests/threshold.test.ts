import { expect, test } from "vite-plus/test"
import { Schema } from "effect"
import { threshold, ThresholdSchema } from "../src/models/threshold.js"
import { decodeVisualDocumentSync } from "../src/schema/index.js"

const decode = Schema.decodeUnknownSync(ThresholdSchema, {
  onExcessProperty: "error"
})
const example = ThresholdSchema.make({
  question: "Which response misses the deadline?",
  direction: "atMost",
  limit: 320,
  unit: "ms",
  cases: [
    {
      label: "Prices",
      value: 320
    },
    {
      label: "Image",
      value: 400
    }
  ],
  source: "Illustrative page load. Both times start at navigation.",
  date: "18 December 2026",
  limits:
    "The deadline includes a response that arrives exactly on time. Drawing the page takes additional time."
})

test("a deadline includes the instant the response arrives", () => {
  const page = decodeVisualDocumentSync(threshold(decode(example)))
  expect(page.context?.conclusion).toBe(
    "Prices: exactly at the limit. Image: 80 ms over the limit."
  )
  const block = page.blocks[0]
  if (block?._tag !== "Figure") throw new Error("Missing first-read figure")
  const frame = block.frames[0]
  expect(frame.equation).toContain("400 ms − 320 ms = 80 ms")
  expect(frame.drawing?.alt).toContain("Prices: 320 ms")
  expect(
    frame.drawing?.paths.find((path) => path.measure?.name === "Limit")?.measure
      ?.right
  ).toBe(320)
})

test("a minimum also handles zero and fractional amounts", () => {
  const page = decodeVisualDocumentSync(
    threshold(
      decode({
        ...example,
        unit: "L",
        limit: 0.3,
        direction: "atLeast",
        cases: [
          { label: "Tank A", value: 0 },
          { label: "Tank B", value: 0.4 }
        ]
      })
    )
  )
  expect(page.context?.conclusion).toBe(
    "Tank A: 0.3 L short of the minimum. Tank B: 0.1 L above the minimum."
  )
})

test("reject ambiguous cases and invalid thresholds", () => {
  for (const change of [
    { limit: 0 },
    { limit: Infinity },
    { unit: " " },
    { cases: [example.cases[0], example.cases[0]] },
    { cases: [{ label: "One", value: -1 }, example.cases[0]] }
  ])
    expect(() => decode({ ...example, ...change })).toThrow()
})
