import { Match, Schema } from "effect"
import type { VisualDocument } from "../schema/index.js"
import { braking, BrakingSchema } from "./braking.js"
import { gears, GearsSchema } from "./gears.js"
import { lookup, LookupSchema } from "./lookup.js"
import { savings, SavingsSchema } from "./savings.js"
import { threshold, ThresholdSchema } from "./threshold.js"
import { timeout, TimeoutSchema } from "./timeout.js"
import { wing, WingSchema } from "./wing.js"

export const ModelInputSchema = Schema.Struct({
  model: Schema.Union([
    BrakingSchema,
    TimeoutSchema,
    SavingsSchema,
    LookupSchema,
    GearsSchema,
    WingSchema,
    ThresholdSchema
  ])
})
export type ModelInput = typeof ModelInputSchema.Type

export const illustrate = (input: ModelInput): VisualDocument =>
  Match.value(input.model).pipe(
    Match.tagsExhaustive({
      Braking: braking,
      Timeout: timeout,
      Savings: savings,
      Lookup: lookup,
      Gears: gears,
      Wing: wing,
      Threshold: threshold
    })
  )
