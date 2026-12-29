import * as Schema from "effect/Schema"

export const ToneSchema = Schema.Literals([
  "default",
  "accent",
  "ok",
  "warn",
  "danger"
])
export type Tone = typeof ToneSchema.Type

export const ThemeStyleSchema = Schema.Literals(["nova", "vega", "maia"])
export type ThemeStyle = typeof ThemeStyleSchema.Type

export const RenderModeSchema = Schema.Literals(["t3", "standalone"])
export type RenderMode = typeof RenderModeSchema.Type

/** A chart has this many colours, and each one stands for one series. */
export const SERIES_COLORS = 6

export const BadgeSchema = Schema.Struct({
  label: Schema.String,
  tone: Schema.optional(ToneSchema)
})
export type Badge = typeof BadgeSchema.Type

export const CalloutSchema = Schema.Struct({
  tone: Schema.optional(Schema.Literals(["info", "ok", "warn", "danger"])),
  title: Schema.optional(Schema.String),
  text: Schema.String
})
export type Callout = typeof CalloutSchema.Type

export const FileCategorySchema = Schema.Literals([
  "core",
  "tests",
  "mechanical"
])
export type FileCategory = typeof FileCategorySchema.Type

export const FileStatusSchema = Schema.Literals([
  "added",
  "modified",
  "removed",
  "renamed"
])
export type FileStatus = typeof FileStatusSchema.Type
