import { Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import { projectMap } from "../core/mapProjection.js"
import { MapBlockSchema } from "../schema/scenes.js"
import type { MapBlock } from "../schema/scenes.js"
import { formatMeasurement } from "./helpers.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const Message = UiSchema.TaggedEnum({ Selected: { index: Schema.Int } })
const coordinates = ({ latitude, longitude }: MapBlock["places"][number]) =>
  `${formatMeasurement(Math.abs(latitude), "°")}${latitude < 0 ? "S" : "N"} ${formatMeasurement(Math.abs(longitude), "°")}${longitude < 0 ? "W" : "E"}`

export const MapView = Html.component({
  name: "MapView",
  props: Schema.Struct({ block: MapBlockSchema }),
  model: Schema.Struct({ selected: Schema.Int }),
  message: Message
}).make({
  init: () => ({ selected: 0 }),
  update: { Selected: ($, { index }) => $.evolve({ selected: index }) },
  view: (h, model) => {
    const { block } = h.props
    const { places, outlines } = projectMap(block)
    const selected = block.places[model.selected] ?? block.places[0]
    return h.section.class("ev-panel").children(
      h.h2.class("ev-title").children(block.title),
      block.subtitle !== undefined &&
        h.p.class("ev-sub").children(block.subtitle),
      h.div.class("ev-map").children(
        h.svg
          .attrs({
            viewBox: "0 0 600 360",
            role: "img",
            "aria-label": block.ariaLabel
          })
          .children(
            ...outlines.map((ring) =>
              h.path.attrs({
                d: `M${ring.map(({ x, y }) => `${String(x)} ${String(y)}`).join(" L")} Z`,
                fill: "var(--ev-raised)",
                stroke: "var(--ev-fg-muted)",
                "stroke-width": "1.5"
              })
            )
          ),
        ...places.map(({ x, y }, index) =>
          h.button
            .class("ev-map-pin")
            .attrs({
              type: "button",
              "aria-label": `Locate ${block.places[index]?.label ?? ""}`,
              "aria-describedby": h.id("detail", index),
              "aria-pressed": model.selected === index ? "true" : "false",
              style: `left:${String(x / 6)}%;top:${String(y / 3.6)}%`
            })
            .on("click", Message.Selected({ index }))
            .children(String(index + 1))
        )
      ),
      h.p.class("ev-map-caption").children("North ↑ · Latitude and longitude"),
      h.div.class("ev-scene-list").children(
        ...block.places.map((place, index) => {
          const coordinateId = h.id("coordinates", index)
          const detailId = h.id("detail", index)
          return h.button
            .attrs({
              type: "button",
              "aria-label": `${String(index + 1)}. ${place.label}`,
              "aria-describedby": `${coordinateId} ${detailId}`,
              "aria-pressed": model.selected === index ? "true" : "false"
            })
            .on("click", Message.Selected({ index }))
            .children(
              h.span.class("ev-mono").children(String(index + 1)),
              h.span.attr("data-ev-first-read", "").children(place.label),
              h.span
                .class("ev-mono")
                .id(coordinateId)
                .attr("data-ev-first-read", "")
                .children(coordinates(place)),
              h.span
                .id(detailId)
                .class("ev-place-detail")
                .attr("data-ev-first-read", "")
                .children(place.detail)
            )
        })
      ),
      ScenarioCopy(h, {
        key: "copy",
        props: {
          text: `${block.title}\n${selected.label} (${coordinates(selected)})\n${selected.detail}`
        }
      })
    )
  }
})
