import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { SpecDecodeError } from "../errors.js"
import { VisualBlockSchema } from "./blocks.js"
import { RenderModeSchema, ThemeStyleSchema } from "./common.js"

export * from "./common.js"
export * from "./blocks.js"
export * from "./analysis.js"
export * from "./comparisons.js"
export * from "./figure.js"
export * from "./scenes.js"

const ContextText = Schema.String.check(Schema.isPattern(/\S/u))

export const VisualDocumentSchema = Schema.Struct({
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  context: Schema.optionalKey(
    Schema.Struct({
      source: ContextText,
      date: ContextText,
      conclusion: ContextText,
      limits: ContextText
    })
  ),
  style: Schema.optional(ThemeStyleSchema),
  mode: Schema.optional(RenderModeSchema),
  blocks: Schema.Array(VisualBlockSchema)
})
export type VisualDocument = typeof VisualDocumentSchema.Type

const decodeSync = Schema.decodeUnknownSync(VisualDocumentSchema, {
  onExcessProperty: "error"
})

const decodeJsonSync = Schema.decodeSync(
  Schema.fromJsonString(VisualDocumentSchema),
  {
    onExcessProperty: "error"
  }
)

export const decodeVisualDocumentSync = (input: unknown): VisualDocument =>
  decodeSync(input)

export const decodeVisualDocumentJsonSync = (raw: string): VisualDocument =>
  decodeJsonSync(raw)

const decodeEffect = Schema.decodeUnknownEffect(VisualDocumentSchema, {
  onExcessProperty: "error"
})

export const decodeVisualDocument = (
  input: unknown
): Effect.Effect<VisualDocument, SpecDecodeError> =>
  decodeEffect(input).pipe(
    Effect.mapError(({ message }) => new SpecDecodeError({ message }))
  )
