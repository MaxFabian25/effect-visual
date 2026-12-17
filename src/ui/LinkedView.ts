import { Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import { LinkedBlockSchema } from "../schema/analysis.js"
import type { LinkedBlock } from "../schema/analysis.js"
import { ChartBlockSchema } from "../schema/blocks.js"
import { analysisHeading } from "./AnalysisView.js"
import { renderHorizontalBars } from "./ChartView.js"
import { formatMeasurement } from "./helpers.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const Message = UiSchema.TaggedEnum({ Selected: { id: Schema.String } })
const initial = (block: LinkedBlock) => block.initialId ?? block.rows[0].id

export const LinkedView = Html.component({
  name: "LinkedView",
  props: Schema.Struct({ block: LinkedBlockSchema }),
  model: Schema.Struct({ id: Schema.String }),
  message: Message
}).make({
  init: ($) => ({ id: initial($.props.block) }),
  update: {
    Selected: ($, { id }) => $.evolve({ id })
  },
  view: (h, { id }) => {
    const { block } = h.props
    const { rows, metrics } = block
    const selected = rows.findIndex((row) => row.id === id)
    const current = rows[selected] ?? rows[0]
    const categories = rows.map((row) => row.label)
    const readings = metrics.map(({ label, unit }, i) => {
      const value = current.values[i]
      return `${label}: ${typeof value === "number" ? formatMeasurement(value, unit) : "No value"}`
    })
    const summary = [current.label, ...readings].join(" · ")
    return h.section
      .class("ev-panel ev-analysis")
      .attr("aria-label", block.ariaLabel)
      .children(
        analysisHeading(h, block, Message.Selected({ id: initial(block) })),
        h.div.class("ev-linked").children(
          ...metrics.map(({ label, unit }, i) =>
            renderHorizontalBars(
              h,
              ChartBlockSchema.make({
                chartType: "hbar",
                title: label,
                ariaLabel: label,
                unit,
                categories,
                series: [
                  {
                    name: label,
                    values: rows.map((row) => row.values[i] ?? null)
                  }
                ]
              }),
              selected,
              (index) => Message.Selected({ id: rows[index]?.id ?? current.id })
            )
          )
        ),
        h.output.attr("aria-live", "polite").children(summary),
        ScenarioCopy(h, {
          key: "copy",
          props: { text: `${block.title}\n${summary}` }
        })
      )
  }
})
