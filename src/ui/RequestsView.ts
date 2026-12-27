import { Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import { pointScale } from "../core/analysis.js"
import { RequestsBlockSchema } from "../schema/analysis.js"
import type { RequestsBlock } from "../schema/analysis.js"
import { analysisHeading, scaleLabels } from "./AnalysisView.js"
import { difference, formatMeasurement } from "./helpers.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const Message = UiSchema.TaggedEnum({ Selected: { index: Schema.Int } })

const concurrent = ({ requests, unit }: RequestsBlock, index: number) => {
  const current = requests[index]
  if (!current) return ""
  const overlaps = requests.flatMap(({ label, start, end }, i) => {
    if (i === index) return []
    const from = Math.max(start, current.start)
    const to = Math.min(end, current.end)
    if (from < to)
      return [`${label} for ${formatMeasurement(difference(to, from), unit)}`]
    const inside =
      (start < from && from < end) ||
      (current.start < from && from < current.end) ||
      (start === end && current.start === current.end)
    return from === to && inside
      ? [`${label} at ${formatMeasurement(from, unit)}`]
      : []
  })
  return overlaps.length === 0
    ? `${current.label} had no overlap.`
    : `${current.label} overlapped with ${overlaps.join(" · ")}.`
}

export const RequestsView = Html.component({
  name: "RequestsView",
  props: Schema.Struct({ block: RequestsBlockSchema }),
  model: Schema.Struct({ selected: Schema.Int }),
  message: Message
}).make({
  init: () => ({ selected: -1 }),
  update: {
    Selected: ($, { index }) => $.evolve({ selected: index })
  },
  view: (h, { selected }) => {
    const { block } = h.props
    const { requests, unit } = block
    const current = requests[selected]
    const summary = concurrent(block, selected)
    const scale = pointScale([0, ...requests.map(({ end }) => end)])
    return h.section
      .class("ev-panel ev-analysis")
      .attr("aria-label", block.ariaLabel)
      .children(
        analysisHeading(h, block, Message.Selected({ index: -1 })),
        h.div.class("ev-range-list").children(
          scaleLabels(h, scale, unit),
          ...requests.map(({ label, start, end }, index) => {
            const from = scale.percent(start)
            const to = scale.percent(end)
            const active = index === selected
            return h.button
              .class("ev-range-row")
              .attrs({
                type: "button",
                "aria-pressed": active ? "true" : "false"
              })
              .on("click", Message.Selected({ index: active ? -1 : index }))
              .children(
                h.span.class("ev-category").children(label),
                h.span
                  .class("ev-range-reading")
                  .children(
                    `${formatMeasurement(start, unit)} to ${formatMeasurement(end, unit)} · `,
                    h.strong(formatMeasurement(difference(end, start), unit))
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
                    from === to
                      ? h.line.attrs({
                          x1: `${from}%`,
                          x2: `${from}%`,
                          y1: "4",
                          y2: "18",
                          stroke: "var(--ev-fg)"
                        })
                      : h.rect.attrs({
                          x: `${from}%`,
                          width: `${to - from}%`,
                          y: "5",
                          height: "12",
                          fill: active
                            ? "var(--ev-chart-1)"
                            : "var(--ev-fg-muted)"
                        })
                  )
              )
          })
        ),
        h.output.attr("aria-live", "polite").children(summary),
        current !== undefined &&
          ScenarioCopy(h, {
            key: "copy",
            props: {
              text: [
                block.title,
                `${current.label}: ${formatMeasurement(current.start, unit)} to ${formatMeasurement(current.end, unit)}`,
                summary
              ].join("\n")
            }
          })
      )
  }
})
