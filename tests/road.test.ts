import { expect, test } from "vite-plus/test"
import { Predicate, Schema } from "effect"
import { braking, BrakingSchema } from "../src/models/braking.js"
import { decodeVisualDocumentSync } from "../src/schema/index.js"

const picture = (
  startsKmh: readonly [number, number],
  reactionS = 1,
  brakingMps2 = 10
) => {
  const input = BrakingSchema.make({ startsKmh, reactionS, brakingMps2 })
  const doc = decodeVisualDocumentSync(braking(input))
  const figure = doc.blocks[0]
  if (!Predicate.isTagged(figure, "Figure")) throw new Error("Missing road")
  const frame = figure.frames[0]
  const drawing = frame.drawing
  if (!drawing?.scale) throw new Error("Missing road scale")
  return {
    ...frame,
    title: doc.title,
    conclusion: doc.context?.conclusion,
    alt: drawing.alt,
    text: drawing.labels?.map((item) => item.text),
    marks: drawing.paths.flatMap((path) => path.measure ?? [])
  }
}

test("the road rejects wrong units, impossible stops and unsupported precision", () => {
  const decode = Schema.decodeUnknownSync(BrakingSchema, {
    onExcessProperty: "error"
  })
  const valid = BrakingSchema.make({
    startsKmh: [72, 90],
    reactionS: 1.25,
    brakingMps2: 9.81
  })
  expect(decode(valid)).toEqual(valid)
  for (const change of [
    { startsKmh: [72] },
    { startsKmh: [72, 90, 81] },
    { startsKmh: [9, 20] },
    { startsKmh: [10, 201] },
    { startsKmh: [72, 72.5] },
    { startsMps: [20, 25] },
    { reactionS: -0.01 },
    { reactionS: 5.01 },
    { reactionS: 1.234 },
    { reactionS: "1 s" },
    { brakingMps2: 0.99 },
    { brakingMps2: 15.01 },
    { brakingMps2: 1.001 },
    { brakingMps2: NaN },
    { brakingMps2: Infinity }
  ]) {
    expect(() => decode({ ...valid, ...change })).toThrow(Schema.SchemaError)
  }
})

test("changing 90 to 81 updates the equation, picture, explanation and accessible text", () => {
  const road = picture([72, 90])
  expect(road.title).toContain("40 m")
  expect(road.text).toContain("Stopped")
  expect(road.text).toContain("16.25 m")
  expect(road.caption).toContain("15 m")
  expect(road.caption).toContain("56.25 m")
  expect(road.equation).toContain("15 m + 16.25 m = 31.25 m")
  expect(road.equation).toContain("90 km/h × √(16.25 ÷ 31.25)")
  for (const part of [
    road.equation,
    road.text?.join(" "),
    road.alt,
    road.conclusion
  ])
    expect(part).toContain("64.9 km/h")
  const changed = picture([72, 81])
  for (const part of [
    changed.equation,
    changed.text?.join(" "),
    changed.alt,
    changed.conclusion
  ]) {
    expect(part).toContain("45 km/h")
    expect(part).not.toContain("64.9")
  }
  expect(changed.caption).toContain("17.5 m")
  expect(changed.caption).toContain("47.81 m")
  expect(picture([81, 72])).toEqual(changed)
})

test("equal starts and crossings before or exactly at brake onset have distinct explanations", () => {
  const tie = picture([72, 72])
  expect(tie.text?.filter((item) => item === "Stopped")).toHaveLength(2)
  expect(tie.text).not.toContain("still to go")
  expect(tie.equation).toContain("40 m")
  expect(tie.conclusion).toContain("Both")
  const reacting = picture([36, 90])
  expect(reacting.title).toContain("15 m")
  expect(reacting.caption).toContain("still reacting")
  expect(reacting.text).toContain("10 m")
  expect(reacting.text).toContain("31.25 m")
  const boundary = picture([36, 54])
  expect(boundary.caption).toContain("at the line")
  expect(boundary.text).not.toContain("0 m")
  expect(boundary.text).not.toContain("reaction left")
  expect(picture([36, 90], 0).text).not.toContain("reacting")
})

test("both front bumpers, strip ends and displayed speeds agree with elapsed-time motion", () => {
  for (const [low, high, time, brake] of [
    [72, 90, 1, 10],
    [36, 90, 1, 10],
    [36, 54, 1, 10],
    [72, 72, 1, 10],
    [10, 200, 0, 15],
    [10, 11, 0.01, 15],
    [72, 73, 1, 10],
    [199, 200, 5, 1],
    [43, 82, 1.25, 9.81]
  ] as const) {
    const example = picture([low, high], time, brake)
    const stop = (kmh: number) => {
      const speed = (kmh * 1000) / 3600
      return speed * time + (speed / 2) * (speed / brake)
    }
    const line = stop(low)
    for (const [name, kmh] of [
      ["First", low],
      ["Second", high]
    ] as const) {
      const marks = example.marks.filter((m) => m.name.startsWith(name))
      const end = (what: string) =>
        marks.find((m) => m.name === `${name} ${what}`)?.right
      expect(end("front bumper")).toBeCloseTo(line, 9)
      expect(end("reaction ends")).toBeCloseTo(((kmh * 1000) / 3600) * time, 9)
      expect(end("stop")).toBeCloseTo(stop(kmh), 9)
      const strips = marks.filter(({ left }) => left !== undefined)
      expect(strips[0]?.left).toBe(0)
      for (const [index, strip] of strips.entries()) {
        expect(strip.unit).toBe("m")
        expect(strip.right).toBeGreaterThan(strip.left ?? Infinity)
        if (index > 0) expect(strips[index - 1]?.right).toBe(strip.left)
      }
      expect(strips.at(-1)?.right).toBeCloseTo(stop(kmh), 9)
      expect(strips.some((strip) => strip.right === end("front bumper"))).toBe(
        true
      )
    }
    const start = (high * 1000) / 3600
    let before = 0
    let after = start / brake
    for (let i = 0; i < 50; i++) {
      const elapsed = (before + after) / 2
      const mean = start - (brake * elapsed) / 2
      if (start * time + mean * elapsed < line) before = elapsed
      else after = elapsed
    }
    const atLine = (start - brake * after) * 3.6
    const speed = Math.round(atLine * 10) / 10
    const displayed = example.text?.filter(
      (item) => item.endsWith("km/h") || item === "Stopped"
    )
    expect(displayed?.at(-1)).toContain(
      speed === 0 ? "Stopped" : `${speed} km/h`
    )
  }
})
