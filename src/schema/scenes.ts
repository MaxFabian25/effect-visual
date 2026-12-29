import { Schema } from "effect"
import { SERIES_COLORS } from "./common.js"

const text = Schema.String.check(Schema.isPattern(/\S/u))
const positive = Schema.Finite.check(Schema.isGreaterThan(0))
const heading = {
  title: text,
  subtitle: Schema.optionalKey(text),
  ariaLabel: text
}

export const IllustrationBlockSchema = Schema.TaggedStruct("Illustration", {
  ...heading,
  steps: Schema.NonEmptyArray(
    Schema.Struct({
      kind: Schema.Literals(["repository", "file", "screen", "database"]),
      label: text,
      contents: Schema.NonEmptyArray(text),
      detail: text
    })
  ).check(Schema.isMinLength(2))
})
export type IllustrationBlock = typeof IllustrationBlockSchema.Type

export const FlowBlockSchema = Schema.TaggedStruct("Flow", {
  ...heading,
  unit: text,
  links: Schema.NonEmptyArray(
    Schema.Struct({ from: text, to: text, value: positive })
  ).check(
    Schema.makeFilter((links) => {
      const sources = new Map<string, Set<string>>()
      let total = 0
      for (const { from, to, value } of links) {
        const targets = sources.get(from) ?? new Set<string>()
        if (targets.has(to))
          return "Combine duplicate flows into one quantity per pair."
        targets.add(to)
        sources.set(from, targets)
        total += value
      }
      if (sources.size > SERIES_COLORS)
        return `A flow has ${String(SERIES_COLORS)} colours, one for each source, and this one has ${String(sources.size)} sources. Add the smallest up as "Other".`
      return Number.isFinite(total) || "The flow total must be finite."
    })
  )
})
export type FlowBlock = typeof FlowBlockSchema.Type

const coordinates = {
  latitude: Schema.Finite.check(
    Schema.isBetween({ minimum: -90, maximum: 90 })
  ),
  longitude: Schema.Finite.check(
    Schema.isBetween({ minimum: -180, maximum: 180 })
  )
}

export const MapBlockSchema = Schema.TaggedStruct("Map", {
  ...heading,
  places: Schema.NonEmptyArray(
    Schema.Struct({ ...coordinates, label: text, detail: text })
  ),
  outlines: Schema.optionalKey(
    Schema.Array(
      Schema.Array(Schema.Struct(coordinates)).check(Schema.isMinLength(3))
    )
  )
})
export type MapBlock = typeof MapBlockSchema.Type

const vector = Schema.Struct({
  x: Schema.Finite,
  y: Schema.Finite,
  z: Schema.Finite
})
const sphere = { label: text, radius: positive }
const body = Schema.Union([
  Schema.Struct({ ...sphere, orbit: Schema.Literal(0) }),
  Schema.Struct({
    ...sphere,
    orbit: positive,
    period: positive,
    inclination: Schema.optionalKey(Schema.Finite),
    phase: Schema.optionalKey(Schema.Finite)
  }),
  Schema.Struct({
    ...sphere,
    position: vector,
    velocity: vector,
    acceleration: Schema.optionalKey(vector)
  })
])

const axes = ["x", "y", "z"] as const
export const sceneExtent = (
  bodies: ReadonlyArray<typeof body.Type>,
  duration: number
) =>
  bodies.reduce((largest, item) => {
    if ("orbit" in item) return Math.max(largest, item.orbit + item.radius)
    return Math.max(
      largest,
      ...axes.map(
        (axis) =>
          Math.abs(item.position[axis]) +
          Math.abs(item.velocity[axis]) * duration +
          (Math.abs(item.acceleration?.[axis] ?? 0) * duration * duration) / 2 +
          item.radius
      )
    )
  }, 0)

export const SimulationBlockSchema = Schema.TaggedStruct("Simulation", {
  ...heading,
  timeUnit: text,
  duration: positive,
  bodies: Schema.NonEmptyArray(body)
}).check(
  Schema.makeFilter(({ duration, bodies }) => {
    if (!Number.isFinite(sceneExtent(bodies, duration)))
      return "The scene must stay finite over the full duration."
    if (bodies.filter((item) => "orbit" in item && item.orbit === 0).length > 1)
      return "Only one body can occupy the fixed centre."
    return (
      bodies.some((item) =>
        "orbit" in item
          ? item.orbit > 0
          : axes.some(
              (axis) =>
                item.velocity[axis] !== 0 ||
                (item.acceleration?.[axis] ?? 0) !== 0
            )
      ) || "Supply at least one moving body."
    )
  })
)
export type SimulationBlock = typeof SimulationBlockSchema.Type
