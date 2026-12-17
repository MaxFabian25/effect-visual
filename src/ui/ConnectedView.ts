import { Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import { pointScale } from "../core/analysis.js"
import { ConnectedBlockSchema } from "../schema/analysis.js"
import { analysisHeading, scaleLabels } from "./AnalysisView.js"
import { difference, formatDifference, formatMeasurement } from "./helpers.js"

export const ConnectedView = Html.component({
  name: "ConnectedView",
  props: Schema.Struct({ block: ConnectedBlockSchema }),
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const { block } = h.props
    const { rows, unit } = block
    const scale = pointScale(
      rows.flatMap(({ before, after }) => [before, after])
    )
    return h.section
      .class("ev-panel ev-analysis")
      .attr("aria-label", block.ariaLabel)
      .children(
        analysisHeading(h, block),
        h.div
          .class("ev-chart-legend")
          .children(
            h.span
              .class("ev-legend-item")
              .children(h.span.class("ev-open-dot"), block.beforeLabel),
            h.span
              .class("ev-legend-item")
              .children(h.span.class("ev-solid-dot"), block.afterLabel)
          ),
        h.div.class("ev-range-list").children(
          scaleLabels(h, scale, unit),
          ...rows.map(({ label, before, after }) => {
            const x1 = `${scale.percent(before)}%`
            const x2 = `${scale.percent(after)}%`
            return h.div.class("ev-range-row").children(
              h.span.class("ev-category").children(label),
              h.span
                .class("ev-range-reading")
                .children(
                  h.span.class("ev-sr-only").children(block.beforeLabel, " "),
                  formatMeasurement(before, unit),
                  " → ",
                  h.span.class("ev-sr-only").children(block.afterLabel, " "),
                  formatMeasurement(after, unit),
                  " · ",
                  h.strong(formatDifference(difference(after, before), unit))
                ),
              h.svg
                .attrs({ "aria-hidden": "true", width: "100%", height: "22" })
                .children(
                  h.line.attrs({
                    x1: "0",
                    x2: "100%",
                    y1: "11",
                    y2: "11",
                    stroke: "var(--ev-hairline)"
                  }),
                  h.line.attrs({
                    x1,
                    x2,
                    y1: "11",
                    y2: "11",
                    stroke: "var(--ev-fg-muted)",
                    "stroke-width": "2"
                  }),
                  h.circle.attrs({
                    cx: x1,
                    cy: "11",
                    r: "7",
                    fill: "var(--ev-bg-standalone)",
                    stroke: "var(--ev-fg)",
                    "stroke-width": "2"
                  }),
                  h.circle.attrs({
                    cx: x2,
                    cy: "11",
                    r: "4",
                    fill: "var(--ev-chart-1)"
                  })
                )
            )
          })
        )
      )
  }
})
