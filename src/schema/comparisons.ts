import { Schema } from "effect"

const label = Schema.String.check(Schema.isPattern(/\S/u))
const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const RatesBlockSchema = Schema.TaggedStruct("Rates", {
  title: label,
  subtitle: Schema.optional(label),
  population: Schema.Literals(["disjoint", "overlapping", "unknown"]),
  pool: Schema.optional(Schema.Boolean),
  rows: Schema.NonEmptyArray(
    Schema.Struct({ label, numerator: count, denominator: count })
  )
}).check(
  Schema.makeFilter(({ population, pool, rows }) => {
    if (pool && population !== "disjoint")
      return "Only pool disjoint populations."
    if (new Set(rows.map((row) => row.label)).size !== rows.length)
      return "Label each population distinctly."
    if (rows.some((row) => row.numerator > row.denominator))
      return "A count cannot exceed its population."
    if (
      pool &&
      !Number.isSafeInteger(rows.reduce((sum, row) => sum + row.denominator, 0))
    )
      return "The combined population must be a safe integer."
    return true
  })
)
export type RatesBlock = typeof RatesBlockSchema.Type

export const VariantSchema = Schema.Struct({
  name: label,
  heading: label,
  description: label,
  action: label,
  layout: Schema.Literals(["stacked", "inline"]),
  emphasis: Schema.Literals(["solid", "outline"])
})

export const VariantsBlockSchema = Schema.TaggedStruct("Variants", {
  title: label,
  subtitle: Schema.optional(label),
  variants: Schema.NonEmptyArray(VariantSchema).check(Schema.isMinLength(2))
}).check(
  Schema.makeFilter(
    ({ variants }) =>
      new Set(variants.map((v) => v.name)).size === variants.length ||
      "Give each design a distinct name."
  )
)
export type VariantsBlock = typeof VariantsBlockSchema.Type
