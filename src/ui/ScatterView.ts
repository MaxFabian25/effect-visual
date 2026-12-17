import { Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import { pointScale } from "../core/analysis.js"
import { ScatterBlockSchema } from "../schema/analysis.js"
import type { ScatterBlock } from "../schema/analysis.js"
import { analysisHeading, scaleLabels } from "./AnalysisView.js"
import { formatMeasurement } from "./helpers.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

type Point = ScatterBlock["points"][number]
const Message = UiSchema.TaggedEnum({ Selected: { index: Schema.Int } })
const range = ({ interval }: Point) =>
  interval === undefined
    ? "No interval"
    : `${formatMeasurement(interval.low)} to ${formatMeasurement(interval.high)}`

const reading = (block: ScatterBlock, point: Point) =>
  [
    point.label,
    `${block.xLabel}: ${formatMeasurement(point.x)}`,
    `${block.yLabel}: ${formatMeasurement(point.y)}`,
    ...(block.intervalLabel ? [`${block.intervalLabel}: ${range(point)}`] : [])
  ].join(" · ")

export const ScatterView = Html.component({
  name: "ScatterView",
  props: Schema.Struct({ block: ScatterBlockSchema }),
  model: Schema.Struct({ selected: Schema.Int }),
  message: Message
}).make({
  init: () => ({ selected: 0 }),
  update: {
    Selected: ($, { index }) => $.evolve({ selected: index })
  },
  view: (h, { selected }) => {
    const { block } = h.props
    const { points, xLabel, yLabel, intervalLabel } = block
    const current = reading(block, points[selected] ?? points[0])
    const x = pointScale(points.map((point) => point.x))
    const y = pointScale(
      points.flatMap(({ interval, y }) =>
        interval ? [interval.low, interval.high] : [y]
      )
    )
    return h.section
      .class("ev-panel ev-analysis")
      .attr("aria-label", block.ariaLabel)
      .children(
        analysisHeading(h, block, Message.Selected({ index: 0 })),
        h.div
          .class("ev-chart-legend")
          .children(
            h.span
              .class("ev-legend-item")
              .children(h.span.class("ev-solid-dot"), yLabel),
            intervalLabel &&
              h.span
                .class("ev-legend-item")
                .children(h.span.class("ev-whisker"), intervalLabel)
          ),
        h.div.class("ev-scatter").children(
          scaleLabels(h, y),
          h.div.class("ev-scatter-plot").children(
            ...points.map(
              ({ x: value, interval }, index) =>
                interval !== undefined &&
                h.span.class("ev-whisker").attrs({
                  "aria-hidden": "true",
                  "data-active": String(index === selected),
                  style: `left:${x.percent(value)}%;bottom:${y.percent(interval.low)}%;height:${y.percent(interval.high) - y.percent(interval.low)}%`
                })
            ),
            ...points.map((point, index) =>
              h.button
                .class("ev-scatter-point")
                .attrs({
                  type: "button",
                  "aria-label": reading(block, point),
                  "aria-pressed": selected === index ? "true" : "false",
                  style: `left:${x.percent(point.x)}%;bottom:${y.percent(point.y)}%`
                })
                .on("click", Message.Selected({ index }))
            )
          ),
          scaleLabels(h, x),
          h.span.children(xLabel)
        ),
        h.div.class("ev-chart-readout").children(
          h.select
            .class("ev-select")
            .attr("aria-label", `Inspect: ${block.ariaLabel}`)
            .value(String(selected))
            .on("change", ({ value }) =>
              Message.Selected({ index: Number(value) })
            )
            .children(
              ...points.map(({ label }, i) =>
                h.option.attr("value", String(i)).children(label)
              )
            ),
          h.output.attr("aria-live", "polite").children(current)
        ),
        h.details
          .class("ev-fold")
          .children(
            h.summary("Data table"),
            h.div
              .class("ev-table-wrap")
              .children(
                h.table
                  .class("ev-table")
                  .children(
                    h.caption(block.ariaLabel),
                    h.thead.children(
                      h.tr.children(
                        h.th.attr("scope", "col").children("Point"),
                        h.th.attr("scope", "col").children(xLabel),
                        h.th.attr("scope", "col").children(yLabel),
                        intervalLabel &&
                          h.th.attr("scope", "col").children(intervalLabel)
                      )
                    ),
                    h.tbody.children(
                      ...points.map((point) =>
                        h.tr.children(
                          h.th.attr("scope", "row").children(point.label),
                          h.td.children(formatMeasurement(point.x)),
                          h.td.children(formatMeasurement(point.y)),
                          intervalLabel && h.td.children(range(point))
                        )
                      )
                    )
                  )
              )
          ),
        ScenarioCopy(h, {
          key: "copy",
          props: { text: `${block.title}\n${current}` }
        })
      )
  }
})
