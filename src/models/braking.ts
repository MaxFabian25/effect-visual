import { Schema } from "effect"
import { FigureBlockSchema } from "../schema/index.js"
import type { FigureDrawing, VisualDocument } from "../schema/index.js"
import { scale } from "./scale.js"

const speed = Schema.Int.check(Schema.isBetween({ minimum: 10, maximum: 200 }))
const hundredths = (minimum: number, maximum: number) =>
  Schema.Finite.check(
    Schema.isBetween({ minimum, maximum }),
    Schema.isMultipleOf(0.01)
  )

export const BrakingSchema = Schema.TaggedStruct("Braking", {
  startsKmh: Schema.Tuple([speed, speed]),
  reactionS: hundredths(0, 5),
  brakingMps2: hundredths(1, 15)
})

type Model = typeof BrakingSchema.Type
type Path = FigureDrawing["paths"][number]
type Label = NonNullable<FigureDrawing["labels"]>[number]

const metres = (m: number) =>
  m > 0 && m < 0.005 ? "<0.01 m" : `${Number(m.toFixed(2))} m`

const run = (kmh: number, { reactionS, brakingMps2 }: Model) => {
  const mps = kmh / 3.6
  const reaction = mps * reactionS
  const braking = mps ** 2 / (2 * brakingMps2)
  return { kmh, reaction, braking, stop: reaction + braking }
}

const compare = (model: Model) => {
  const first = run(Math.min(...model.startsKmh), model)
  const second = run(Math.max(...model.startsKmh), model)
  const line = first.stop
  const tie = first.kmh === second.kmh
  const remaining = second.stop - line
  if (Math.abs(second.reaction - line) <= 4 * Number.EPSILON * line)
    second.reaction = line
  const braked = line - second.reaction
  const kmh =
    braked <= 0
      ? second.kmh
      : second.kmh * Math.sqrt(remaining / second.braking)
  const speedText = `${Number(kmh.toFixed(1))} km/h`
  const atLine = braked > 0 ? `≈ ${speedText}` : speedText
  const conclusion = tie
    ? `Both runs start at ${first.kmh} km/h and stop at ${metres(line)}.`
    : `Starting at ${first.kmh} km/h, the car stops at ${metres(line)}. Starting at ${second.kmh} km/h, it passes that spot at ${braked > 0 ? "about " : ""}${speedText}.`
  return { first, second, line, tie, remaining, braked, atLine, conclusion }
}

type Comparison = ReturnType<typeof compare>

const car = (
  x: number,
  y: number,
  moving: boolean,
  measure: NonNullable<Path["measure"]>
): Path[] => {
  const wheel = (cx: number) =>
    `M${cx - 5.4} ${y - 9}a5.4 5.4 0 1 1 10.8 0a5.4 5.4 0 1 1 -10.8 0Z`
  return [
    {
      d: `M${x} ${y - 10}v-4q0 -4 -9 -5l-11 -8q-4 -3 -12 -3h-10q-5 0 -11 4l-7 4h-6l1 4 -1 9 6 2h55Z`,
      fill: moving ? "accent" : "tint",
      width: 1.2,
      measure
    },
    {
      d: `M${x - 55} ${y - 20}l7 -5q2 -2 6 -2h11q6 0 10 3l7 5h-40Z`,
      fill: "paper",
      width: 1
    },
    { d: `M${x - 37} ${y - 27}l-1 8m-8 -7l-3 7`, width: 2 },
    {
      d: `M${x - 64} ${y - 16}h5l4 2m49 0h5m-43 -2h4m9 0h4m-13 6h18`,
      stroke: moving ? "paper" : "ink",
      width: 1
    },
    {
      d: wheel(x - 52) + wheel(x - 13),
      fill: "ink",
      stroke: "paper",
      width: 1
    },
    { d: `M${x - 52} ${y - 9}h0.1m38.9 0h0.1`, stroke: "paper", width: 4 },
    ...(moving
      ? [
          {
            d: `M${x - 83} ${y - 18}h13m-8 5h11m-14 4h7`,
            stroke: "accent" as const,
            width: 1
          }
        ]
      : [])
  ]
}

const hatching = (left: number, right: number, y: number) => {
  const count = Math.max(1, Math.round((right - left) / 5))
  const step = (right - left) / count
  return Array.from(
    { length: count },
    (_, i) => `M${left + i * step} ${y + 8}l${step} -8`
  ).join(" ")
}

const roadDrawing = ({
  first,
  second,
  line,
  atLine,
  conclusion
}: Comparison): FigureDrawing => {
  const alt = `${conclusion} Braking starts at ${metres(first.reaction)} and ${metres(second.reaction)} respectively. The second run ends at ${metres(second.stop)}.`
  const road = scale(
    "m",
    Math.max(line * 1.5, second.stop),
    line < second.stop / 4 ? 86 : 8
  )
  const x = road.x(line)
  const labels: Label[] = []
  const paths: [Path, ...Path[]] = [
    {
      d: `M${x} 8V88M${x} 138V230`,
      dash: true,
      stroke: "muted",
      width: 1,
      measure: road.end("Comparison line", line)
    },
    { d: `M${x - 4} 3h8l-4 6Z`, fill: "ink", stroke: "none" }
  ]
  const row = (trip: typeof first, name: string, y: number) => {
    const { reaction, stop, kmh } = trip
    const moving = stop > line
    const startY = y - (x < 165 ? 36 : 17)
    labels.push(
      { x: 8, y: startY - 21, text: "Start" },
      { x: 8, y: startY, text: `${kmh} km/h` },
      { x: x + 9, y: y - 38, text: `At ${metres(line)}` },
      { x: x + 9, y: y - 17, text: moving ? atLine : "Stopped" }
    )
    paths.push(...car(x, y, moving, road.end(`${name} front bumper`, line)), {
      d: `M${road.axis.left} ${y - 2}H312`,
      stroke: "muted",
      width: 0.6
    })
    const spans = [
      {
        from: 0,
        to: Math.min(line, reaction),
        label: "reacting",
        color: "muted"
      },
      { from: reaction, to: line, label: "braking", color: "accent" },
      { from: line, to: reaction, label: "reaction left", color: "muted" },
      {
        from: Math.max(line, reaction),
        to: stop,
        label: reaction < line ? "still to go" : "braking left",
        color: "accent"
      }
    ] as const
    const visible = spans.filter(({ from, to }) => to > from)
    let minX = 46
    for (const [i, { from, to, label, color }] of visible.entries()) {
      const left = road.x(from)
      const right = road.x(to)
      const measure = road.span(`${name} ${label}`, from, to)
      paths.push(
        from >= line
          ? { d: hatching(left, right, y), stroke: color, measure }
          : {
              d: `M${left} ${y}H${right}v8H${left}Z`,
              fill: color,
              stroke: "none",
              measure
            }
      )
      const center = (left + right) / 2
      const maxX = 274 - (visible.length - 1 - i) * 84
      const labelX = Math.min(maxX, Math.max(minX, center))
      minX = labelX + 84
      if (Math.abs(labelX - center) > 8)
        paths.push({
          d: `M${center} ${y + 11}L${labelX} ${y + 19}`,
          stroke: color,
          width: 0.8
        })
      labels.push(
        { x: labelX, y: y + 34, text: metres(to - from), anchor: "middle" },
        { x: labelX, y: y + 54, text: label, anchor: "middle" }
      )
    }
    paths.push(
      {
        d: `M${road.x(reaction)} ${y - 3}v14`,
        measure: road.end(`${name} reaction ends`, reaction)
      },
      {
        d: `M${road.x(stop)} ${y - 3}v14`,
        stroke: "accent",
        measure: road.end(`${name} stop`, stop)
      }
    )
  }
  row(first, "First", 76)
  row(second, "Second", 218)
  return { alt, scale: road.axis, paths, labels }
}

const term = (m: number) => Number(m.toPrecision(6))

const sum = (a: number, b: number, total: number) => {
  const exact = [a, b, total].every((n) => term(n) === n)
  return `${term(a)} m + ${term(b)} m ${exact ? "=" : "≈"} ${term(total)} m`
}

const explain = (
  { first, second, line, tie, remaining, braked, atLine }: Comparison,
  reactionS: number
) => {
  if (tie) {
    return {
      label: "The stopping distances match",
      equation: sum(first.reaction, first.braking, line),
      caption:
        "Both runs have the same reaction time. Braking starts at the same speed and takes the same distance."
    }
  }
  if (braked <= 0)
    return {
      label: "The car still has its starting speed",
      equation: `${second.kmh} ÷ 3.6 × ${reactionS} ≈ ${metres(second.reaction)}`,
      caption: `At ${second.kmh} km/h the driver ${braked < 0 ? "is still reacting" : "starts braking"} at the line. The car travels ${metres(second.reaction)} during the reaction, then brakes for ${metres(second.braking)} and stops at ${metres(second.stop)}.`
    }
  return {
    label: "Why is the car still moving?",
    equation: `${sum(braked, remaining, second.braking)}\n${second.kmh} km/h × √(${term(remaining)} ÷ ${term(second.braking)})\n${atLine}`,
    caption: `At ${second.kmh} km/h, ${reactionS === 0 ? "braking starts immediately" : `the car travels ${metres(second.reaction)} before braking`}. By the line it has used ${metres(braked)} of the ${metres(second.braking)} it needs. It travels another ${metres(remaining)} and stops at ${metres(second.stop)}. Braking distance grows with the square of speed, so the square root converts the fraction of distance left into the fraction of speed left.`
  }
}

export const braking = (model: Model): VisualDocument => {
  const comparison = compare(model)
  return {
    title: `Speed of two braking cars at the ${metres(comparison.line)} line`,
    context: {
      conclusion: comparison.conclusion,
      source: "OpenStax, University Physics, vol. 1, §3.4. Illustrative inputs",
      date: "18 December 2026",
      limits:
        "Level road. The strips share a scale. The cars are symbols. Distance labels round to centimetres. Real stopping distances vary."
    },
    blocks: [
      FigureBlockSchema.make({
        title: comparison.tie
          ? "Two identical runs"
          : "Same place, different times",
        subtitle: `${model.reactionS === 0 ? "Braking starts immediately." : `The driver reacts for ${model.reactionS} s.`} The brakes reduce speed by ${model.brakingMps2} m/s each second.`,
        layout: "sequence",
        height: 282,
        frames: [
          {
            ...explain(comparison, model.reactionS),
            drawing: roadDrawing(comparison)
          }
        ]
      })
    ]
  }
}
