import { Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import { layoutFlow } from "../core/flow.js"
import { FlowBlockSchema } from "../schema/scenes.js"
import { ScenarioCopy } from "./ScenarioCopy.js"
import { formatMeasurement } from "./helpers.js"

const Message = UiSchema.TaggedEnum({ Selected: { index: Schema.Int } })
const color = (index: number) => `var(--ev-chart-${String((index % 6) + 1)})`

export const FlowView = Html.component({
  name: "FlowView",
  props: Schema.Struct({ block: FlowBlockSchema }),
  model: Schema.Struct({ selected: Schema.NullOr(Schema.Int) }),
  message: Message
}).make({
  init: () => ({ selected: null }),
  update: {
    Selected: ($, { index }) =>
      $.evolve({ selected: $.model.selected === index ? null : index })
  },
  view: (h, model) => {
    const { block } = h.props
    const { height, total, bands, sources, destinations } = layoutFlow(
      block.links
    )
    const selected = model.selected === null ? undefined : bands[model.selected]
    const reading = selected
      ? `${formatMeasurement(selected.value)} of ${formatMeasurement(selected.sourceTotal)} from ${selected.from} · ${formatMeasurement(selected.value)} of ${formatMeasurement(selected.destinationTotal)} to ${selected.to}`
      : `${formatMeasurement(total, block.unit)} in total`
    const labels = (nodes: typeof sources) =>
      h.div.children(
        ...nodes.map((node) =>
          h.div
            .attr("style", `top:${String((node.centre / height) * 100)}%`)
            .children(
              h.strong.children(node.label),
              h.span.class("ev-mono").children(formatMeasurement(node.total))
            )
        )
      )
    return h.section.class("ev-panel").children(
      h.h2.class("ev-title").children(block.title),
      block.subtitle !== undefined &&
        h.p.class("ev-sub").children(block.subtitle),
      h.div
        .class("ev-flow")
        .attr("style", `height:${String(height)}rem`)
        .children(
          labels(sources),
          h.svg
            .attrs({
              role: "img",
              "aria-label": block.ariaLabel,
              viewBox: `0 0 100 ${String(height)}`,
              preserveAspectRatio: "none"
            })
            .children(
              ...bands.map(
                ({ left, right, height: width, sourceIndex }, index) => {
                  const [a, b, c, d] = [
                    left,
                    right,
                    right + width,
                    left + width
                  ].map(String)
                  return h.path
                    .attrs({
                      d: `M0 ${a} C48 ${a} 52 ${b} 100 ${b} V${c} C52 ${c} 48 ${d} 0 ${d}Z`,
                      fill: color(sourceIndex),
                      opacity:
                        model.selected === index
                          ? "1"
                          : selected
                            ? "0.12"
                            : "0.62"
                    })
                    .on("click", Message.Selected({ index }))
                }
              )
            ),
          labels(destinations)
        ),
      h.div.class("ev-scene-list").children(
        ...bands.map((band, index) => {
          const quantity = formatMeasurement(band.value, block.unit)
          return h.button
            .attrs({
              type: "button",
              "aria-pressed": model.selected === index ? "true" : "false",
              "aria-label": `${band.from} to ${band.to}: ${quantity}`
            })
            .on("click", Message.Selected({ index }))
            .children(
              h.span
                .class("ev-scene-key")
                .attr("style", `background:${color(band.sourceIndex)}`),
              h.span.children(`${band.from} → ${band.to}`),
              h.strong.class("ev-mono").children(quantity)
            )
        })
      ),
      h.p.class("ev-scene-note").attr("role", "status").children(reading),
      selected &&
        ScenarioCopy(h, {
          key: "copy",
          props: {
            text: `${block.title}\n${selected.from} → ${selected.to}: ${formatMeasurement(selected.value, block.unit)}\n${reading}`
          }
        })
    )
  }
})
