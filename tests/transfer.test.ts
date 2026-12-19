import { Database } from "bun:sqlite"
import { expect, test } from "vite-plus/test"
import { Schema } from "effect"
import { gears, GearsSchema } from "../src/models/gears.js"
import { lookup, LookupSchema } from "../src/models/lookup.js"
import { savings, SavingsSchema } from "../src/models/savings.js"
import { wing, WingSchema } from "../src/models/wing.js"
import {
  decodeVisualDocumentSync,
  FigureBlockSchema
} from "../src/schema/index.js"
import type { VisualDocument } from "../src/schema/index.js"

const illustration = (document: VisualDocument) => {
  const { blocks, context } = decodeVisualDocumentSync(document)
  const figure = blocks.find(Schema.is(FigureBlockSchema))
  const frame = figure?.frames[0]
  if (!frame?.drawing?.scale || !context)
    throw new Error("Missing measured illustration")
  const art = frame.drawing
  return {
    ...frame,
    context,
    art,
    labels: art.labels?.map(({ text }) => text),
    measurements: art.paths.flatMap(({ measure }) => measure ?? [])
  }
}

test("the last deposit can reverse the lead, leave a deficit or produce a tie", () => {
  for (const [ratePercent, lump, margin] of [
    [10, 420, "$2.10 ahead"],
    [8, 420, "$2.99 behind"],
    [0, 400, "tied"]
  ] as const) {
    const { labels, measurements, context, art, equation, caption } =
      illustration(
        savings(SavingsSchema.make({ yearly: 100, lump, ratePercent }))
      )
    const growth = 1 + ratePercent / 100
    const balance = 100 * (growth ** 3 + growth ** 2 + growth + 1)
    const single = lump * growth
    const simple = 400 + 6 * ratePercent
    expect(labels).toContain(`$${balance.toFixed(2)}`)
    expect(labels).toContain(`$${single.toFixed(2)}`)
    expect(labels?.at(-1)).toBe(margin)
    expect(context.conclusion).toContain(margin)
    expect(equation).toContain(`$${balance.toFixed(2)}`)
    expect(art.alt).toContain(
      `$${balance.toFixed(2)} against $${single.toFixed(2)}`
    )
    expect(caption).toContain(`$${simple.toFixed(2)}`)
    expect(caption).toContain(`$${(balance - simple).toFixed(2)}`)
    expect(measurements).toHaveLength(2)
    for (const [index, amount] of [simple, balance].entries()) {
      expect(measurements[index]?.left).toBeCloseTo(
        Math.min(0, amount - single),
        8
      )
      expect(measurements[index]?.right).toBeCloseTo(
        Math.max(0, amount - single),
        8
      )
    }
  }
})

test("a larger early balance need not cross over, and sub-cent interest is not zero", () => {
  const ahead = illustration(
    savings(SavingsSchema.make({ yearly: 80, lump: 81, ratePercent: 10 }))
  )
  expect(ahead.context.conclusion).toContain(
    "from $202.18 ahead to $282.18 ahead"
  )
  expect(ahead.labels).toContain("$264.80")
  const tiny = illustration(
    savings(SavingsSchema.make({ yearly: 1, lump: 4, ratePercent: 1 }))
  )
  expect(tiny.caption).toContain("under $0.01")
  expect(tiny.measurements[1]?.right).toBeCloseTo(0.020401, 8)
})

test("savings does not silently change a percentage or deposit into a different amount", () => {
  const valid = SavingsSchema.make({ yearly: 100, lump: 420, ratePercent: 10 })
  const accepts = Schema.is(SavingsSchema)
  expect(accepts(valid)).toBe(true)
  for (const change of [
    { yearly: 0 },
    { lump: 1.5 },
    { ratePercent: 0.1 },
    { ratePercent: 21 }
  ]) {
    expect(accepts({ ...valid, ...change })).toBe(false)
  }
})

test("the pictured plans visit the rows SQLite reads for a match or a miss", () => {
  using db = new Database(":memory:")
  db.run("CREATE TABLE fruit(id INTEGER PRIMARY KEY, name TEXT, price INTEGER)")
  db.run(
    "INSERT INTO fruit(name, price) VALUES ('Pear',7), ('Plum',1), ('Apple',6), ('Peach',4), ('Fig',9), ('Lime',2)"
  )
  const visited: number[] = []
  db.function("visit", (id: number) => {
    visited.push(id)
    return 1
  })
  for (const indexed of [false, true]) {
    if (indexed) db.run("CREATE INDEX by_name ON fruit(name)")
    const query = db.prepare(
      "SELECT price FROM fruit WHERE visit(id) AND name=?"
    )
    for (const target of ["Peach", "Apple", "Lime", "Mango"]) {
      visited.length = 0
      const [[price] = []] = query.values(target)
      const { context, art, measurements, caption } = illustration(
        lookup(LookupSchema.make({ target }))
      )
      const result =
        price === undefined
          ? "return no rows"
          : `return a price of ${String(price)}`
      expect(context.conclusion).toContain(result)
      expect(art.alt).toContain(result)
      expect(measurements[indexed ? 1 : 0]?.right).toBe(visited.length)
      if (!indexed) {
        expect(art.alt).toContain(visited.join(", "))
      } else if (price === undefined) {
        expect(caption).toContain(`no entry for ${target}`)
      } else {
        expect(caption).toContain(`points to row ${visited[0]}`)
      }
    }
  }
})

test("lookup accepts literal names, not SQL or markup", () => {
  const accepts = Schema.is(LookupSchema)
  const valid = LookupSchema.make({ target: "Pear" })
  expect(accepts(valid)).toBe(true)
  for (const target of ["", "Peach'", "Pear</script>", "A".repeat(16)]) {
    expect(accepts({ ...valid, target })).toBe(false)
  }
})

test("the same one-metre section changes tilt and reverses the force below zero", () => {
  for (const [angleDeg, coefficient, newtons, direction] of [
    [0, "0.000", "0 N/m", "symmetric"],
    [5, "0.548", "≈ 132 N/m", "air down"],
    [2, "0.219", "≈ 53 N/m", "air down"],
    [-8, "-0.877", "≈ -211 N/m", "air up"]
  ] as const) {
    const { labels, measurements, equation, art, context } = illustration(
      wing(WingSchema.make({ angleDeg }))
    )
    expect(labels).toContain("0 N/m")
    expect(labels).toContain(newtons)
    expect(art.alt).toContain(newtons)
    expect(equation).toContain(coefficient)
    expect(equation).toContain(newtons)
    expect(context.conclusion).toContain(direction)
    expect(measurements[0]?.right).toBe(1)
    expect(measurements[1]?.right).toBeCloseTo(
      Math.cos((angleDeg * Math.PI) / 180),
      8
    )
  }
  const accepts = Schema.is(WingSchema)
  const valid = WingSchema.make({ angleDeg: 8 })
  expect(accepts(valid)).toBe(true)
  expect(accepts({ ...valid, angleDeg: 20 })).toBe(false)
  expect(accepts({ ...valid, angleDeg: -9 })).toBe(false)
})

test("the pitch circles share a contact point and the output preserves input power", () => {
  for (const [driverTeeth, drivenTeeth, inputRpm, inputTorqueNm, change] of [
    [20, 40, 120, 2, "more slowly"],
    [36, 12, 100, 3, "faster"],
    [18, 18, 72, 4, "same tooth count"]
  ] as const) {
    const { labels, measurements, context, equation, caption, art } =
      illustration(
        gears(
          GearsSchema.make({
            driverTeeth,
            drivenTeeth,
            inputRpm,
            inputTorqueNm
          })
        )
      )
    const tangentialSpeed = (2 * Math.PI * driverTeeth * inputRpm) / 60
    const radiansPerSecond = tangentialSpeed / drivenTeeth
    const watts = (2 * Math.PI * inputRpm * inputTorqueNm) / 60
    const speed = `${Math.round((30 * radiansPerSecond) / Math.PI)} rpm`
    const torque = `${Math.round(watts / radiansPerSecond)} N·m`
    expect(context.conclusion).toContain(change)
    expect(context.conclusion).toContain("opposite")
    expect(labels?.at(-1)).toBe(`${speed} · ${torque}`)
    expect(art.alt).toContain(`${drivenTeeth} teeth: ${speed} · ${torque}`)
    expect(caption).toContain(`${watts.toFixed(2)} W`)
    expect(equation).toContain(`= ${speed}`)
    expect(equation).toContain(`= ${torque}`)
    expect(measurements.map(({ left, right }) => [left, right])).toEqual([
      [-driverTeeth * 2, 0],
      [0, driverTeeth * 2],
      [-driverTeeth * 2, 0],
      [0, drivenTeeth * 2]
    ])
  }
})

test("gear inputs require whole teeth and positive, finite speed and torque", () => {
  const valid = GearsSchema.make({
    driverTeeth: 20,
    drivenTeeth: 40,
    inputRpm: 120,
    inputTorqueNm: 2
  })
  const accepts = Schema.is(GearsSchema)
  expect(accepts(valid)).toBe(true)
  for (const change of [
    { driverTeeth: 20.5 },
    { drivenTeeth: 0 },
    { inputRpm: Infinity },
    { inputTorqueNm: -1 }
  ]) {
    expect(accepts({ ...valid, ...change })).toBe(false)
  }
})

test("a non-integral gear ratio marks rounded results as estimates", () => {
  const { labels, equation } = illustration(
    gears(
      GearsSchema.make({
        driverTeeth: 13,
        drivenTeeth: 36,
        inputRpm: 100,
        inputTorqueNm: 2
      })
    )
  )
  expect(labels).toContain("≈ 36.11 rpm · ≈ 5.54 N·m")
  expect(equation).toContain("100 × 13/36 ≈ 36.11 rpm")
  expect(equation).toContain("2 × 36/13 ≈ 5.54 N·m")
})
