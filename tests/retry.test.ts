import { expect, test } from "vite-plus/test"
import { Predicate, Schema } from "effect"
import { evalExpr } from "../src/core/expr.js"
import { timeout, TimeoutSchema } from "../src/models/timeout.js"
import { decodeVisualDocumentSync } from "../src/schema/index.js"

const decode = Schema.decodeUnknownSync(TimeoutSchema, {
  onExcessProperty: "error"
})

test("the counter accepts only a bounded count and a positive whole increment", () => {
  const valid = TimeoutSchema.make({ initial: 5, add: 2 })
  expect(decode(valid)).toEqual(valid)
  for (const change of [
    { initial: -1 },
    { initial: 0.1 },
    { initial: 1000 },
    { add: 0 },
    { add: -1 },
    { add: 1.1 },
    { add: 1000 },
    { add: Infinity },
    { add: "<script/>" },
    { reply: 9 }
  ]) {
    expect(() => decode({ ...valid, ...change })).toThrow(Schema.SchemaError)
  }
})

test("identical screens, the printed retry table and the trial agree with a request log", () => {
  for (const [initial, add] of [
    [5, 2],
    [0, 1],
    [41, 13],
    [999, 999]
  ] as const) {
    const doc = decodeVisualDocumentSync(
      timeout(TimeoutSchema.make({ initial, add }))
    )
    const [figure, trial] = doc.blocks
    if (
      !Predicate.isTagged(figure, "Figure") ||
      !Predicate.isTagged(trial, "Playground")
    )
      throw new Error("Show the stored values and retry table before the trial")
    const { drawing, equation, caption } = figure.frames[0]
    const labels = drawing?.labels ?? []
    const screens = labels.filter((item) => item.text === "Timed out")
    expect(screens).toHaveLength(2)
    expect(screens[0]?.x).toBe(screens[1]?.x)
    const stored = [initial, initial + add]
    for (const [i, value] of stored.entries()) {
      const screen = screens[i]
      const row = labels.filter((item) => item.y === screen?.y)
      expect(row.at(-1)?.text).toBe(String(value))
      expect(drawing?.alt).toContain(
        `${i === 0 ? "Lost request" : "Lost reply"}: Timed out, counter ${value}.`
      )
    }
    expect(doc.context?.conclusion).toContain(`${initial} or ${initial + add}`)
    expect(equation).toContain(
      `${initial} + ${add} + ${add} = ${initial + 2 * add}`
    )
    expect(caption).toContain(`adds ${add}`)
    const policy = trial.controls[0]
    if (!Predicate.isTagged(policy, "Select"))
      throw new Error("Missing retry selector")
    expect(trial.chart?.categories).toEqual(["Lost request", "Lost reply"])
    expect(trial.chart?.series[0]?.values).toEqual(stored)
    expect(trial.chart?.series[1]?.values).toEqual(
      trial.outputs.map(({ id }) => id)
    )
    expect(trial.chart?.referenceLine?.value).toBe(initial + add)
    expect(policy.options.map(({ label }) => label)).toEqual([
      "No record",
      "Same ID",
      "New ID"
    ])
    for (const option of policy.options) {
      const expected = [false, true].map((firstArrived) => {
        const log = new Set<string>()
        let counter = initial
        for (const id of [
          ...(firstArrived ? ["original"] : []),
          option.label === "New ID" ? "retry" : "original"
        ]) {
          if (!log.has(id)) counter += add
          if (option.label !== "No record") log.add(id)
        }
        return counter
      })
      const y = labels.find((item) => item.text === option.label)?.y
      expect(y).toBeGreaterThan(screens[1]?.y ?? 0)
      expect(
        labels.filter((item) => item.y === y).map((item) => item.text)
      ).toEqual([option.label, ...expected.map(String)])
      expect(drawing?.alt).toContain(
        `${option.label}: ${expected.join(" and ")}.`
      )
      const env = { policy: option.value }
      expect(trial.outputs.map(({ expr }) => evalExpr(expr, env))).toEqual(
        expected
      )
      const active = trial.feedback?.filter(({ when }) => evalExpr(when, env))
      expect(active).toHaveLength(1)
      expect(active?.[0]?.text).toContain(String(expected[1]))
    }
  }
})
