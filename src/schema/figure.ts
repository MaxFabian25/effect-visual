import { Schema } from "effect"

const text = Schema.String.check(Schema.isPattern(/\S/u))
const between = (minimum: number, maximum: number) =>
  Schema.Finite.check(Schema.isBetween({ minimum, maximum }))

const paint = Schema.Literals([
  "ink",
  "muted",
  "accent",
  "ok",
  "warn",
  "paper",
  "tint",
  "none"
])
export type FigurePaint = typeof paint.Type

const parameters = new Map([
  ["M", 2],
  ["L", 2],
  ["H", 1],
  ["V", 1],
  ["C", 6],
  ["S", 4],
  ["Q", 4],
  ["T", 2],
  ["A", 7],
  ["Z", 0]
])

const pathData = Schema.String.check(
  Schema.makeFilter((d) => {
    const invalid =
      "Use SVG path data beginning with a move and containing complete drawing commands."
    if (!/^[ \t\r\n]*[Mm][ \t\r\n,+.\da-zA-Z-]*$/u.test(d)) return invalid
    const number = /\s*(?:,\s*)?([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/uy
    const flag = /\s*(?:,\s*)?([01])/uy
    let draws = false
    for (const part of d.trim().split(/(?=[MLHVCSQTAZ])/iu)) {
      const command = part.charAt(0).toUpperCase()
      const size = parameters.get(command)
      const args = part.slice(1).trim()
      if (size === undefined || args.startsWith(",")) return invalid
      if (size === 0) {
        if (args) return invalid
        continue
      }
      let offset = 0
      let count = 0
      while (offset < args.length) {
        const index = count % size
        const token =
          command === "A" && (index === 3 || index === 4) ? flag : number
        token.lastIndex = offset
        const match = token.exec(args)
        if (!match) return invalid
        const value = Number(match[1])
        if (!Number.isFinite(Math.fround(value))) return invalid
        if (command === "A" && index < 2 && value < 0) return invalid
        offset = token.lastIndex
        count++
      }
      if (!count || count % size) return invalid
      if (command !== "M" || count > 2) draws = true
    }
    return draws || invalid
  })
)

const scale = Schema.Struct({
  left: between(0, 320),
  right: between(0, 320),
  min: Schema.Finite,
  max: Schema.Finite,
  unit: text
}).check(
  Schema.makeFilter(
    ({ left, right, min, max }) =>
      (left < right && min < max && Number.isFinite(max - min)) ||
      "Use an increasing horizontal scale with a finite range."
  )
)

const measure = Schema.Struct({
  name: text,
  unit: text,
  left: Schema.optionalKey(Schema.Finite),
  right: Schema.optionalKey(Schema.Finite)
}).check(
  Schema.makeFilter(({ left, right }) => {
    if (left === undefined && right === undefined)
      return "Measure at least one edge of the path."
    if (left !== undefined && right !== undefined && left > right)
      return "A path's left edge cannot be beyond its right edge."
    return undefined
  })
)

const path = Schema.Struct({
  d: pathData,
  measure: Schema.optionalKey(measure),
  stroke: Schema.optionalKey(paint),
  fill: Schema.optionalKey(paint),
  width: Schema.optionalKey(between(0.5, 12)),
  dash: Schema.optionalKey(Schema.Boolean)
}).check(
  Schema.makeFilter(
    ({ stroke, fill = "none" }) =>
      stroke !== "none" || fill !== "none" || "Give each path a stroke or fill."
  )
)

export const FigureDrawingSchema = Schema.Struct({
  alt: text,
  scale: Schema.optionalKey(scale),
  paths: Schema.NonEmptyArray(path),
  labels: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        x: between(0, 320),
        y: between(0, 400),
        text,
        anchor: Schema.optionalKey(Schema.Literals(["start", "middle", "end"]))
      })
    )
  ),
  notes: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        x: between(10, 310),
        y: between(10, 390),
        label: text,
        text
      })
    )
  )
}).check(
  Schema.makeFilter(({ paths, scale }) => {
    for (const [index, { measure }] of paths.entries()) {
      if (!measure) continue
      const path = ["paths", index, "measure"]
      if (!scale || measure.unit !== scale.unit)
        return { path, issue: "Use a drawing scale with the measured unit." }
      if (
        [measure.left, measure.right].some(
          (edge) => edge !== undefined && (edge < scale.min || edge > scale.max)
        )
      )
        return { path, issue: "Keep measured edges inside the scale." }
    }
    return undefined
  })
)
export type FigureDrawing = typeof FigureDrawingSchema.Type

const description = { label: text, caption: text }
const frame = Schema.Union([
  Schema.Struct({
    ...description,
    drawing: FigureDrawingSchema,
    equation: Schema.optionalKey(text)
  }),
  Schema.Struct({
    ...description,
    equation: text,
    drawing: Schema.optionalKey(FigureDrawingSchema)
  })
])

export const FigureBlockSchema = Schema.TaggedStruct("Figure", {
  title: text,
  subtitle: Schema.optionalKey(text),
  layout: Schema.Literals(["sequence", "parallel"]),
  height: between(80, 400),
  frames: Schema.NonEmptyArray(frame)
}).check(
  Schema.makeFilter(({ frames, height }) => {
    for (const [index, item] of frames.entries()) {
      if (
        item.drawing?.labels?.some((label) => label.y > height) ||
        item.drawing?.notes?.some((note) => note.y + 10 > height)
      )
        return {
          path: ["frames", index, "drawing"],
          issue: "Keep labels and numbered markers inside the drawing."
        }
    }
    return undefined
  })
)
export type FigureBlock = typeof FigureBlockSchema.Type
