import { expect, test } from "vite-plus/test"
import { Option, Schema } from "effect"
import {
  FlowBlockSchema,
  IllustrationBlockSchema,
  MapBlockSchema,
  SimulationBlockSchema
} from "../src/schema/scenes.js"

const heading = { title: "Test", ariaLabel: "Example scene" }
const accepts = <S extends Schema.ConstraintDecoder<unknown>>(schema: S) => {
  const decode = Schema.decodeUnknownOption(schema, {
    onExcessProperty: "error"
  })
  return (input: unknown) => Option.isSome(decode(input))
}

test("illustrations need an ordered connection and actual content inside each object", () => {
  const step = {
    kind: "file",
    label: "Draft",
    contents: ["Title"],
    detail: "Not yet published."
  } as const
  const block = IllustrationBlockSchema.make({
    ...heading,
    steps: [step, { ...step, kind: "screen" }]
  })
  const valid = accepts(IllustrationBlockSchema)
  expect(valid(block)).toBe(true)
  expect(valid({ ...block, steps: [step] })).toBe(false)
  expect(valid({ ...block, steps: [step, { ...step, contents: [] }] })).toBe(
    false
  )
  expect(valid({ ...block, steps: [step, { ...step, kind: "iframe" }] })).toBe(
    false
  )
})

test("a flow specifies positive finite quantities and one total per pair", () => {
  const link = { from: "Web", to: "Paid", value: 5 }
  const block = FlowBlockSchema.make({
    ...heading,
    unit: "orders",
    links: [link]
  })
  const valid = accepts(FlowBlockSchema)
  expect(valid(block)).toBe(true)
  expect(valid({ ...block, links: [] })).toBe(false)
  expect(valid({ ...block, links: [link, { ...link, value: 1 }] })).toBe(false)
  for (const value of [0, -1, Infinity, NaN]) {
    expect(valid({ ...block, links: [{ ...link, value }] })).toBe(false)
  }
  expect(
    valid({
      ...block,
      links: [
        { ...link, value: Number.MAX_VALUE },
        { ...link, to: "Trial", value: Number.MAX_VALUE }
      ]
    })
  ).toBe(false)
})

test("map coordinates apply to points and polygon vertices, not arbitrary remote tiles", () => {
  const place = {
    label: "Port",
    latitude: 56,
    longitude: 10,
    detail: "Ferry landing"
  }
  const point = { latitude: 54, longitude: 9 }
  const block = MapBlockSchema.make({ ...heading, places: [place] })
  const valid = accepts(MapBlockSchema)
  expect(valid(block)).toBe(true)
  expect(valid({ ...block, places: [] })).toBe(false)
  expect(valid({ ...block, places: [{ ...place, latitude: -91 }] })).toBe(false)
  expect(valid({ ...block, outlines: [[point, point]] })).toBe(false)
  expect(
    valid({
      ...block,
      outlines: [[point, point, { ...point, longitude: 181 }]]
    })
  ).toBe(false)
  expect(
    valid({ ...block, tiles: "https://example.invalid/{z}/{x}/{y}" })
  ).toBe(false)
})

test("a simulation needs motion over a non-zero period and cannot hide two fixed centres", () => {
  const centre = { label: "Star", orbit: 0, radius: 2 } as const
  const body = { label: "Planet", orbit: 5, radius: 1, period: 12 }
  const block = SimulationBlockSchema.make({
    ...heading,
    duration: 12,
    timeUnit: "days",
    bodies: [centre, body]
  })
  const valid = accepts(SimulationBlockSchema)
  expect(valid(block)).toBe(true)
  expect(valid({ ...block, duration: 0 })).toBe(false)
  expect(valid({ ...block, bodies: [centre] })).toBe(false)
  expect(
    valid({ ...block, bodies: [centre, { ...centre, label: "Twin" }, body] })
  ).toBe(false)
  expect(valid({ ...block, bodies: [{ ...body, period: 0 }] })).toBe(false)
  expect(valid({ ...block, bodies: [{ ...body, radius: -1 }] })).toBe(false)
  const ball = {
    label: "Ball",
    radius: 1,
    position: { x: 0, y: 1, z: 2 },
    velocity: { x: 4, y: 6, z: 0 }
  }
  expect(valid({ ...block, bodies: [ball] })).toBe(true)
  expect(
    valid({ ...block, bodies: [{ ...ball, velocity: { x: 0, y: 0, z: 0 } }] })
  ).toBe(false)
  expect(
    valid({ ...block, bodies: [{ ...ball, position: { x: 0, y: 1 } }] })
  ).toBe(false)
  expect(
    valid({
      ...block,
      bodies: [{ ...ball, velocity: { x: Number.MAX_VALUE, y: 1, z: 2 } }]
    })
  ).toBe(false)
})
