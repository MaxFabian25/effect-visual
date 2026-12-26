import { Schema } from "effect"
import { Html, HtmlSubscription } from "effect/ui/html"
import * as UiSchema from "effect/ui/UiSchema"
import { projectScene } from "../core/simulation.js"
import { SimulationBlockSchema } from "../schema/scenes.js"
import type { SimulationBlock } from "../schema/scenes.js"
import { formatNumber, seriesColor } from "./helpers.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const ticks = 100
const controls = (duration: number) =>
  [
    {
      field: "time",
      label: "Time",
      min: 0,
      max: duration,
      step: duration / ticks
    },
    { field: "rotation", label: "Rotation", min: 0, max: 360, step: 1 },
    { field: "tilt", label: "Tilt", min: -90, max: 90, step: 1 }
  ] as const
const Message = UiSchema.TaggedEnum({
  Changed: {
    field: Schema.Literals(["time", "rotation", "tilt"]),
    value: Schema.Finite
  },
  Toggled: {},
  Frame: { delta: Schema.Finite },
  Reset: {}
})

const initial = ({ bodies }: SimulationBlock) => ({
  time: 0,
  rotation: 0,
  playing: false,
  tilt: bodies.some((item) => "period" in item) ? 30 : 0
})
const playbackMs = 8000
const timeDisplay = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 5
})

export const SimulationView = Html.component({
  name: "SimulationView",
  props: Schema.Struct({ block: SimulationBlockSchema }),
  model: Schema.Struct({
    time: Schema.Finite,
    rotation: Schema.Finite,
    tilt: Schema.Finite,
    playing: Schema.Boolean
  }),
  message: Message
}).make({
  init: ($) => initial($.props.block),
  update: {
    Changed: ($, { field, value }) =>
      field === "time"
        ? $.evolve({ time: value, playing: false })
        : $.evolve({ [field]: value }),
    Toggled: ($) => {
      const { time, playing } = $.model
      const { duration } = $.props.block
      if (playing) {
        const tick = Math.round((time / duration) * ticks)
        return $.evolve({ playing: false, time: (tick / ticks) * duration })
      }
      return $.evolve({ playing: true, time: time === duration ? 0 : time })
    },
    Frame: ($, { delta }) => {
      const { duration } = $.props.block
      const time = Math.min(
        duration,
        $.model.time + (Math.min(delta, 100) / playbackMs) * duration
      )
      return $.evolve({ time, playing: time < duration })
    },
    Reset: ($) => initial($.props.block)
  },
  subscriptions: ({ model }) => [
    model.playing &&
      HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta }))
  ],
  view: (h, model) => {
    const { block } = h.props
    const frame = projectScene(block, model)
    const rows = [...frame]
      .sort((a, b) => a.index - b.index)
      .map(({ label, position, index }) => ({
        label,
        index,
        value: `x ${formatNumber(position.x)} · y ${formatNumber(position.y)} · z ${formatNumber(position.z)}`
      }))
    const light = (index: number) => h.id("sphere", index)
    return h.section.class("ev-panel").children(
      h.h2.class("ev-title").children(block.title),
      block.subtitle !== undefined &&
        h.p.class("ev-sub").children(block.subtitle),
      h.svg
        .class("ev-simulation")
        .attrs({
          viewBox: "0 0 480 320",
          role: "img",
          "aria-label": block.ariaLabel
        })
        .children(
          h.defs.children(
            ...frame.map(({ index }) =>
              h.radialGradient
                .attrs({ id: light(index), cx: "34%", cy: "28%", r: "74%" })
                .children(
                  h.stop.attrs({ offset: "0%", "stop-color": "white" }),
                  h.stop.attrs({
                    offset: "35%",
                    "stop-color": seriesColor(index)
                  }),
                  h.stop.attrs({
                    offset: "100%",
                    "stop-color": `color-mix(in oklch, ${seriesColor(index)}, black 52%)`
                  })
                )
            )
          ),
          ...frame.map(
            ({ path, index }) =>
              path !== "" &&
              h.path.attrs({
                d: path,
                fill: "none",
                stroke: seriesColor(index),
                "stroke-width": "1.7",
                "stroke-dasharray": index % 2 === 0 ? "none" : "5 4"
              })
          ),
          ...frame.map(({ x, y, radius, index }) =>
            h.circle.attrs({
              cx: String(x),
              cy: String(y),
              r: String(radius),
              fill: `url(#${light(index)})`
            })
          )
        ),
      h.div.class("ev-controls ev-motion-controls").children(
        h.div.class("ev-seg").children(
          h.button
            .class("ev-action")
            .attr("type", "button")
            .on("click", Message.Toggled())
            .children(model.playing ? "Pause" : "Play"),
          h.button
            .class("ev-action")
            .attr("type", "button")
            .on("click", Message.Reset())
            .children("Reset")
        ),
        ...controls(block.duration).map(({ field, label, min, max, step }) => {
          const id = h.id("motion", field)
          const unit = field === "time" ? block.timeUnit : "°"
          const displayed = formatNumber(model[field], unit, timeDisplay)
          return h.div.class("ev-field").children(
            h.label
              .class("ev-field-label")
              .attr("for", id)
              .children(h.span.children(label), h.strong.children(displayed)),
            h.input
              .attrs({
                id,
                type: "range",
                "aria-label": label,
                "aria-valuetext": displayed,
                min: String(min),
                max: String(max),
                step: String(step)
              })
              .value(String(model[field]))
              .on("input", ({ value }) =>
                Message.Changed({ field, value: Number(value) })
              )
          )
        })
      ),
      h.div
        .class("ev-scene-list")
        .children(
          ...rows.map(({ label, value, index }) =>
            h.div.children(
              h.span
                .class("ev-scene-key")
                .attr("style", `background:${seriesColor(index)}`),
              h.span.children(label),
              h.span.class("ev-mono").children(value)
            )
          )
        ),
      !model.playing &&
        ScenarioCopy(h, {
          key: "copy",
          props: {
            text: [
              block.title,
              `Time: ${formatNumber(model.time, block.timeUnit, timeDisplay)}`,
              `Rotation: ${String(model.rotation)}° · Tilt: ${String(model.tilt)}°`,
              ...rows.map(({ label, value }) => `${label}: ${value}`)
            ].join("\n")
          }
        })
    )
  }
})
