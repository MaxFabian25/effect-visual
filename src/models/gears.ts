import { Schema } from "effect"
import { FigureBlockSchema } from "../schema/index.js"
import type { FigureDrawing, VisualDocument } from "../schema/index.js"
import { cos, sin } from "./angle.js"
import { scale } from "./scale.js"

const teeth = Schema.Int.check(Schema.isBetween({ minimum: 12, maximum: 48 }))

export const GearsSchema = Schema.TaggedStruct("Gears", {
  driverTeeth: teeth,
  drivenTeeth: teeth,
  inputRpm: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  inputTorqueNm: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 40 }))
})

const transfer = (
  input: number,
  numerator: number,
  denominator: number,
  unit: "rpm" | "N·m"
) => {
  const value = (input * numerator) / denominator
  const exact = (input * numerator * 100) % denominator === 0
  const amount = `${exact ? value : value.toFixed(2)} ${unit}`
  return {
    label: exact ? amount : `≈ ${amount}`,
    equation: `${input} × ${numerator}/${denominator} ${exact ? "=" : "≈"} ${amount}`
  }
}

export const gears = ({
  driverTeeth,
  drivenTeeth,
  inputRpm,
  inputTorqueNm
}: typeof GearsSchema.Type): VisualDocument => {
  const speed = transfer(inputRpm, driverTeeth, drivenTeeth, "rpm")
  const torque = transfer(inputTorqueNm, drivenTeeth, driverTeeth, "N·m")
  const power = (inputRpm * inputTorqueNm * Math.PI) / 30
  const difference =
    drivenTeeth === driverTeeth
      ? "Both outputs have the same tooth count, speed and torque."
      : drivenTeeth > driverTeeth
        ? "The larger output turns more slowly but delivers more torque."
        : "The smaller output turns faster but delivers less torque."

  const reach = 2 * Math.max(driverTeeth, drivenTeeth) + 4
  const pitch = scale("mm", reach, 10, 310, -reach)
  const wheel = (
    count: number,
    y: number,
    side: "input" | "output"
  ): FigureDrawing["paths"] => {
    const input = side === "input"
    const center = pitch.x(input ? -count : count)
    const radius = Math.abs(center - pitch.x(0))
    const step = (2 * Math.PI) / count
    const phase = input ? 0 : Math.PI + step / 2
    const ring = (r: number) =>
      `M${center - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0Z`
    const point = (at: number, height: number) => {
      const angle = phase + at * step
      const r = (radius * (count + height)) / count
      return `${center + r * cos(angle)} ${y + r * sin(angle)}`
    }
    const outline = Array.from(
      { length: count },
      (_, i) =>
        `${point(i - 0.3, -2.5)} ${point(i - 0.12, 2)} ${point(i + 0.12, 2)} ${point(i + 0.3, -2.5)}`
    ).join(" ")
    const arm = (input ? 1 : -1) * radius * 0.43
    const arrow = Math.min(5, radius * 0.15)
    return [
      { d: `M${outline}Z`, fill: input ? "paper" : "tint", width: 1 },
      {
        d: ring(radius),
        measure: pitch.span(
          `${count}-tooth ${side} pitch diameter`,
          input ? -2 * count : 0,
          input ? 0 : 2 * count
        ),
        stroke: "muted",
        width: 0.8,
        dash: true
      },
      { d: ring(radius * 0.68), stroke: input ? "muted" : "accent", width: 1 },
      { d: `M${center} ${y} H${pitch.x(0)}`, stroke: "accent", width: 2 },
      { d: ring(radius * 0.2), fill: "paper" },
      { d: ring(radius * 0.07), fill: "ink" },
      {
        d: `M${center - arm} ${y - arrow} a${Math.abs(arm)} ${Math.abs(arm)} 0 0 ${input ? 1 : 0} ${arm * 2} 0 m${-arrow} ${-arrow} ${arrow} ${arrow} ${arrow} ${-arrow}`,
        width: Math.min(2.5, radius * 0.09)
      }
    ]
  }
  const input = `${inputRpm} rpm · ${inputTorqueNm} N·m`
  const output = `${speed.label} · ${torque.label}`
  return {
    title: "A pair of gears before and after one is swapped",
    context: {
      conclusion: `${difference} Both turn opposite to the input.`,
      source:
        "Carnegie Mellon, Mechanisms, section 7.6.1. MathWorks, Simple Gear, Ideal Gear Constraint and Gear Ratio.",
      date: "18 December 2026",
      limits:
        "External gears at constant speed, with equal tooth spacing and no losses. The dashed circles show working radii of 1 mm per tooth. Tooth profiles are schematic."
    },
    blocks: [
      FigureBlockSchema.make({
        title: `The same ${driverTeeth}-tooth gear drives both pairs`,
        subtitle: `The left gear turns clockwise at ${inputRpm} revolutions per minute (rpm) with ${inputTorqueNm} N·m of torque. Compare the outputs on the right.`,
        layout: "sequence",
        height: 372,
        frames: [
          {
            label: `One input turn advances ${driverTeeth} teeth`,
            equation: `${speed.equation}\n${torque.equation}`,
            caption: `That turns the upper output once and the lower one ${driverTeeth}/${drivenTeeth} of a turn. The horizontal lines show the lever arms. The same push on a longer arm gives more torque. Both pairs transmit about ${power.toFixed(2)} W.`,
            drawing: {
              scale: pitch.axis,
              alt: `A clockwise ${driverTeeth}-tooth input drives each output counterclockwise. ${driverTeeth} teeth: ${input}. ${drivenTeeth} teeth: ${output}. ${difference}`,
              paths: [
                { d: "M8 184 H312", stroke: "muted", width: 0.7 },
                ...wheel(driverTeeth, 101, "input"),
                ...wheel(driverTeeth, 101, "output"),
                ...wheel(driverTeeth, 287, "input"),
                ...wheel(drivenTeeth, 287, "output")
              ],
              labels: [
                { x: 8, y: 17, text: `${driverTeeth} → ${driverTeeth} teeth` },
                { x: 312, y: 17, anchor: "end", text: input },
                { x: 8, y: 203, text: `${driverTeeth} → ${drivenTeeth} teeth` },
                { x: 312, y: 203, anchor: "end", text: output }
              ]
            }
          }
        ]
      })
    ]
  }
}
