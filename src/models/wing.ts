import { Schema } from "effect"
import { FigureBlockSchema } from "../schema/index.js"
import type { FigureDrawing, VisualDocument } from "../schema/index.js"
import { cos, sin } from "./angle.js"
import { scale } from "./scale.js"

export const WingSchema = Schema.TaggedStruct("Wing", {
  angleDeg: Schema.Int.check(Schema.isBetween({ minimum: -8, maximum: 8 }))
})

const speed = 20
const density = 1.2
const chord = 1
const projection = scale("m", chord, 69, 239)
const forcePerMetre = (density * speed ** 2 * chord) / 2

const section = (degrees: number, header: number) => {
  const radians = (degrees * Math.PI) / 180
  const coefficient = 2 * Math.PI * radians
  const lift = forcePerMetre * coefficient
  const direction = Math.sign(degrees)
  const angle = `${degrees > 0 ? "+" : ""}${degrees}°`
  const result = degrees === 0 ? "0 N/m" : `≈ ${Math.round(lift)} N/m`
  const tilt = degrees === 0 ? "Level" : degrees > 0 ? "Nose up" : "Nose down"
  const run = chord * cos(radians)
  const rise = (projection.x(chord) - projection.x(0)) * sin(radians)
  const deflection = 1.6 * rise
  const y = header + 66 - Math.min(0, deflection)
  const point = (fraction: number, offset = 0) =>
    `${projection.x(fraction * run) - offset * sin(radians)} ${y + fraction * rise + offset * cos(radians)}`

  const paths: FigureDrawing["paths"] = [
    {
      d: `M${point(0)} C${point(0, -14)} ${point(0.24, -16)} ${point(1)} C${point(0.24, 16)} ${point(0, 14)} ${point(0)}Z`,
      fill: "tint",
      width: 2
    },
    {
      d: `M${point(0)} L${point(1)}`,
      measure: projection.span(`Horizontal reach at ${angle}`, 0, run),
      dash: true,
      width: 1
    },
    ...[-44, -27, -10, 10, 27, 44].map((distance) => {
      const start = y + distance
      const end = start + deflection
      const side = Math.sign(distance)
      return {
        d: `M8 ${start} C55 ${start} 56 ${start} ${point(0.26, distance + side * 11)} S${point(0.7, distance + side * 4)} ${point(1, distance)} Q273 ${start + rise * 1.18} 309 ${end} M302 ${end - 4 - rise * 0.08} L309 ${end} 302 ${end + 4 - rise * 0.08}`,
        stroke: "accent",
        width: 1.3
      } as const
    })
  ]
  const tip = y - direction * 68
  const forceX = projection.x(run / 4)
  const force =
    direction === 0
      ? []
      : ([
          { d: `M${point(0.25)} V${tip}`, stroke: "paper", width: 8 },
          {
            d: `M${point(0.25)} V${tip} m-6 ${direction * 9} 6 ${-direction * 9} 6 ${direction * 9}`,
            stroke: "ink",
            width: 3
          }
        ] as const)
  const labels = [
    { x: 8, y: header, text: `${tilt} · ${angle}` },
    { x: 312, y: header, text: result, anchor: "end" },
    ...(direction === 0 ? [] : [{ x: forceX + 13, y: tip + 5, text: "Lift" }])
  ] as const
  return {
    angle,
    coefficient: coefficient.toFixed(3),
    result,
    paths: [...paths, ...force],
    labels,
    bottom: y + 97,
    tilt
  }
}

export const wing = ({ angleDeg }: typeof WingSchema.Type): VisualDocument => {
  const level = section(0, 20)
  const tilted = section(angleDeg, 185)
  const turning =
    angleDeg === 0
      ? "Both angles are 0°. The flow stays symmetric and the forces balance, so there is no net lift."
      : `At ${tilted.angle}, the wing turns air ${angleDeg > 0 ? "down" : "up"}. The air pushes the wing ${angleDeg > 0 ? "up" : "down"}.`
  return {
    title: "Why does tilting a wing change lift?",
    context: {
      conclusion:
        angleDeg === 0
          ? turning
          : `At 0°, air flows symmetrically around this wing and produces no net lift. ${turning}`,
      source:
        "NASA Glenn, Inclination Effects on Lift, What Is Lift? and Lift Equation.",
      date: "18 December 2026",
      limits:
        "Ideal two-dimensional section at low speed. Air stays attached. The curves and force arrows show direction, not magnitude. At larger angles the flow can separate and lift can fall."
    },
    blocks: [
      FigureBlockSchema.make({
        title: `Same thin, symmetric wing, same ${speed} m/s airflow`,
        subtitle: `Air flows from left to right. The dashed line joins the nose and tail, ${chord} m apart. Lift acts at right angles to the incoming air.`,
        layout: "sequence",
        height: tilted.bottom,
        frames: [
          {
            label: "Lift per metre of wingspan",
            equation: `2π × (${angleDeg} × π/180) ≈ ${tilted.coefficient}\n${forcePerMetre} × ${tilted.coefficient} ${angleDeg === 0 ? "= " : ""}${tilted.result}`,
            caption: `For a small tilt, multiply the angle in radians by 2π to estimate the lift coefficient. Multiply that by ½ × air density × speed² × nose-to-tail length, here ½ × ${density} kg/m³ × (${speed} m/s)² × ${chord} m = ${forcePerMetre} N/m. Positive lift points up.`,
            drawing: {
              scale: projection.axis,
              alt: `Level at ${level.angle}: ${level.result}. ${tilted.tilt} at ${tilted.angle}: ${tilted.result}. ${turning}`,
              paths: [
                { d: "M8 157 H312", stroke: "muted", width: 0.7 },
                ...level.paths,
                ...tilted.paths
              ],
              labels: [...level.labels, ...tilted.labels]
            }
          }
        ]
      })
    ]
  }
}
