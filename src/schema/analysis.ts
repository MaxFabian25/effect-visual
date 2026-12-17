import { Schema } from "effect"

const Label = Schema.String.check(Schema.isPattern(/\S/u))
const heading = {
  title: Label,
  subtitle: Schema.optional(Label),
  ariaLabel: Label
}

const Point = Schema.Struct({
  label: Label,
  x: Schema.Finite,
  y: Schema.Finite,
  interval: Schema.optional(
    Schema.Struct({ low: Schema.Finite, high: Schema.Finite })
  )
}).check(
  Schema.makeFilter(({ y, interval }) =>
    interval && (interval.low > y || interval.high < y)
      ? "The interval must include the plotted y value"
      : undefined
  )
)

export const ScatterBlockSchema = Schema.TaggedStruct("Scatter", {
  ...heading,
  xLabel: Label,
  yLabel: Label,
  points: Schema.NonEmptyArray(Point),
  intervalLabel: Schema.optional(Label)
}).check(
  Schema.makeFilter(({ points, intervalLabel }) => {
    const hasInterval = points.some((point) => point.interval !== undefined)
    if (hasInterval !== (intervalLabel !== undefined)) {
      return "Provide intervalLabel exactly when points include intervals"
    }
    if (new Set(points.map((point) => point.label)).size !== points.length) {
      return "Give each scatter point a distinct label"
    }
  })
)
export type ScatterBlock = typeof ScatterBlockSchema.Type

export const ConnectedBlockSchema = Schema.TaggedStruct("Connected", {
  ...heading,
  beforeLabel: Label,
  afterLabel: Label,
  unit: Schema.optional(Label),
  rows: Schema.NonEmptyArray(
    Schema.Struct({ label: Label, before: Schema.Finite, after: Schema.Finite })
  )
}).check(
  Schema.makeFilter(({ beforeLabel, afterLabel }) =>
    beforeLabel === afterLabel
      ? "Give the two series different labels"
      : undefined
  )
)
export type ConnectedBlock = typeof ConnectedBlockSchema.Type

const Time = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))
const RequestTiming = Schema.Struct({
  label: Label,
  start: Time,
  end: Time
}).check(
  Schema.makeFilter(({ start, end }) =>
    end < start ? "A request cannot end before it starts" : undefined
  )
)

export const RequestsBlockSchema = Schema.TaggedStruct("Requests", {
  ...heading,
  unit: Schema.Literals(["ms", "s"]),
  requests: Schema.NonEmptyArray(RequestTiming)
})
export type RequestsBlock = typeof RequestsBlockSchema.Type

export const LinkedBlockSchema = Schema.TaggedStruct("Linked", {
  ...heading,
  metrics: Schema.Array(
    Schema.Struct({ label: Label, unit: Schema.optional(Label) })
  ).check(Schema.isMinLength(2)),
  rows: Schema.NonEmptyArray(
    Schema.Struct({
      id: Label,
      label: Label,
      values: Schema.Array(Schema.NullOr(Schema.Finite))
    })
  ),
  initialId: Schema.optional(Label)
}).check(
  Schema.makeFilter(({ metrics, rows, initialId }) => {
    const ids = new Set(rows.map(({ id }) => id))
    if (
      ids.size !== rows.length ||
      new Set(rows.map(({ label }) => label)).size !== rows.length
    ) {
      return "Use distinct row IDs and labels across the linked charts"
    }
    if (new Set(metrics.map(({ label }) => label)).size !== metrics.length) {
      return "Use a different label for each metric"
    }
    if (initialId !== undefined && !ids.has(initialId)) {
      return "initialId must name a row"
    }
    if (rows.some(({ values }) => values.length !== metrics.length)) {
      return "Give each row one value per metric, using null for missing observations"
    }
  })
)
export type LinkedBlock = typeof LinkedBlockSchema.Type
