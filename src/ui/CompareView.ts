import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { CompareBlockSchema } from "../schema/blocks.js"
import type { CompareRow } from "../schema/blocks.js"
import {
  deltaClass,
  difference,
  formatDifference,
  formatMeasurement,
  formatSignedDelta
} from "./helpers.js"

const CompareModeSchema = Schema.Literals(["side-by-side", "overlay"])
const OverlaySideSchema = Schema.Literals(["before", "after"])

const ComparePropsSchema = Schema.Struct({
  block: CompareBlockSchema
})

const CompareModelSchema = Schema.Struct({
  mode: CompareModeSchema,
  overlaySide: OverlaySideSchema
})

const CompareMessage = UiSchema.TaggedEnum({
  SetMode: { mode: CompareModeSchema },
  SetOverlaySide: { side: OverlaySideSchema }
})

const formatCellValue = (
  value: number | string,
  unit: string | undefined
): string =>
  typeof value === "number" ? formatMeasurement(value, unit) : value

const relativeChange = (diff: number, before: number) => {
  if (before === 0) return "Relative change undefined from zero"
  if (before < 0) return "No growth rate for a negative baseline"
  return `Relative change: ${formatSignedDelta((diff / before) * 100, "%")}`
}

const deltaCell = (h: Html.H<typeof CompareMessage.Type>, row: CompareRow) => {
  if (typeof row.before !== "number" || typeof row.after !== "number") {
    return h.td
      .class("ev-num")
      .attr("data-heading", "Delta")
      .children(row.before === row.after ? "—" : "Changed")
  }
  const diff = difference(row.after, row.before)
  return h.td
    .class("ev-num", deltaClass(diff, row.higherIsBetter))
    .attr("data-heading", "Delta")
    .children(
      formatDifference(diff, row.unit),
      row.showRelativeChange === true &&
        h.div.class("ev-sub").children(relativeChange(diff, row.before))
    )
}

const CompareDef = Html.component({
  name: "CompareView",
  props: ComparePropsSchema,
  model: CompareModelSchema,
  message: CompareMessage
})

export const CompareView = CompareDef.make({
  init: ($) => ({
    mode: $.props.block.defaultMode ?? "side-by-side",
    overlaySide: "after"
  }),
  update: {
    SetMode: ($, { mode }) => $.evolve({ mode }),
    SetOverlaySide: ($, { side }) => $.evolve({ overlaySide: side })
  },
  view: (h, model) => {
    const { block } = h.props
    const beforeLabel = block.beforeLabel ?? "Before"
    const afterLabel = block.afterLabel ?? "After"

    return h.section.class("ev-panel ev-compare").children(
      h.div
        .class("ev-panel-head")
        .children(
          h.div.children(
            h.h2.class("ev-title").children(block.title),
            block.subtitle !== undefined &&
              h.p.class("ev-sub").children(block.subtitle)
          )
        ),
      h.div.class("ev-toolbar").children(
        h.div.class("ev-seg").children(
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .attr(
              "aria-pressed",
              model.mode === "side-by-side" ? "true" : "false"
            )
            .on("click", CompareMessage.SetMode({ mode: "side-by-side" }))
            .children("Side-by-side"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .attr("aria-pressed", model.mode === "overlay" ? "true" : "false")
            .on("click", CompareMessage.SetMode({ mode: "overlay" }))
            .children("Overlay")
        ),
        model.mode === "overlay" &&
          h.div.class("ev-seg").children(
            h.button
              .class("ev-btn")
              .attr("type", "button")
              .attr(
                "aria-pressed",
                model.overlaySide === "before" ? "true" : "false"
              )
              .on("click", CompareMessage.SetOverlaySide({ side: "before" }))
              .children(beforeLabel),
            h.button
              .class("ev-btn")
              .attr("type", "button")
              .attr(
                "aria-pressed",
                model.overlaySide === "after" ? "true" : "false"
              )
              .on("click", CompareMessage.SetOverlaySide({ side: "after" }))
              .children(afterLabel)
          )
      ),
      h.table
        .class("ev-table")
        .attr(
          "data-view",
          model.mode === "overlay" ? model.overlaySide : "both"
        )
        .children(
          h.thead.children(
            h.tr.children(
              h.th("Metric"),
              h.th.class("ev-num").children(beforeLabel),
              h.th.class("ev-num").children(afterLabel),
              h.th.class("ev-num").children("Delta")
            )
          ),
          h.tbody.children(
            ...block.rows.map((row) =>
              h.tr.children(
                h.th.attr("scope", "row").children(row.label),
                h.td
                  .class("ev-num")
                  .attr("data-heading", beforeLabel)
                  .children(formatCellValue(row.before, row.unit)),
                h.td
                  .class("ev-num")
                  .attr("data-heading", afterLabel)
                  .children(formatCellValue(row.after, row.unit)),
                deltaCell(h, row)
              )
            )
          )
        )
    )
  }
})
