import { Schema } from "effect"
import { FigureBlockSchema } from "../schema/index.js"
import type { FigureDrawing, VisualDocument } from "../schema/index.js"
import { scale } from "./scale.js"

const text = Schema.String.check(Schema.isPattern(/\S/u))
const amount = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: 999999 }),
  Schema.makeFilter(
    (n) => n === Number(n.toFixed(3)) || "Use at most three decimal places."
  )
)
const sample = Schema.Struct({
  label: text.check(Schema.isMaxLength(12)),
  value: amount
})
export const ThresholdSchema = Schema.TaggedStruct("Threshold", {
  question: text,
  source: text,
  date: text,
  limits: text,
  direction: Schema.Literals(["atMost", "atLeast"]),
  unit: text.check(Schema.isMaxLength(6)),
  limit: amount.check(Schema.isGreaterThan(0)),
  cases: Schema.Tuple([sample, sample]).check(
    Schema.makeFilter(
      ([a, b]) =>
        a.label.trim().replace(/\s+/gu, " ") !==
          b.label.trim().replace(/\s+/gu, " ") ||
        "Give each case a distinct name."
    )
  )
})

export const threshold = ({
  question,
  source,
  date,
  limits,
  direction,
  unit,
  limit,
  cases
}: typeof ThresholdSchema.Type): VisualDocument => {
  const maximum = direction === "atMost"
  const rule = maximum ? "At most" : "At least"
  const axis = scale(
    unit,
    Math.max(limit, ...cases.map((c) => c.value)),
    12,
    308
  )
  const quantity = (n: number) => String(Number(n.toFixed(3))) + " " + unit
  const lines = cases.map(({ label, value }, i) => {
    const y = 44 + i * 82
    const above = value > limit
    const gap = quantity(Math.abs(value - limit))
    const result = () => {
      if (value === limit) return "exactly at the limit"
      if (maximum) return above ? gap + " over the limit" : gap + " to spare"
      return above ? gap + " above the minimum" : gap + " short of the minimum"
    }
    const marks: Array<FigureDrawing["paths"][number]> = [
      {
        d: `M12 ${y}H308`,
        stroke: "muted",
        width: 1
      }
    ]
    if (value > 0)
      marks.push({
        d: `M12 ${y - 4}H${axis.x(value)}v8H12Z`,
        stroke: "none",
        fill: "accent",
        measure: axis.span(label, 0, value)
      })
    marks.push({
      d: `M${axis.x(limit)} ${y - 12}v24`,
      stroke: "ink",
      width: 2,
      measure: axis.end("Limit", limit)
    })
    return {
      marks,
      label,
      y,
      value: quantity(value),
      result: label + ": " + result() + ".",
      difference: `${label}: ${quantity(Math.max(value, limit))} − ${quantity(Math.min(value, limit))} = ${gap}`
    }
  })
  const conclusion = lines.map((c) => c.result).join(" ")
  const bound = rule + " " + quantity(limit)
  return {
    title: question,
    context: { source, date, limits, conclusion },
    blocks: [
      FigureBlockSchema.make({
        title: bound,
        subtitle:
          "The bars start at zero. The vertical marks show the same limit on both bars.",
        layout: "sequence",
        height: 168,
        frames: [
          {
            label: "Distance from the limit",
            equation: lines.map((c) => c.difference).join("\n"),
            caption: maximum
              ? "A bar can reach the mark. The part that goes past it exceeds the maximum."
              : "A bar must reach the mark. The gap before it shows the shortfall.",
            drawing: {
              alt:
                bound +
                ". " +
                lines.map((c) => c.label + ": " + c.value + ".").join(" "),
              scale: axis.axis,
              paths: [
                { d: "M12 35v18 M12 117v18", stroke: "muted" },
                ...lines.flatMap((c) => c.marks)
              ],
              labels: lines.flatMap((c) => [
                { x: 12, y: c.y - 22, text: c.label },
                {
                  x: 308,
                  y: c.label.length + c.value.length > 19 ? c.y + 32 : c.y - 22,
                  text: c.value,
                  anchor: "end" as const
                }
              ])
            }
          }
        ]
      })
    ]
  }
}
