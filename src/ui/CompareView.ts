import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { CompareBlockSchema } from "../schema/blocks.js"
import type { CompareRow } from "../schema/blocks.js"
import { formatNumber, formatSignedDelta } from "./helpers.js"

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
): string => (typeof value === "number" ? formatNumber(value, unit) : value)

const computeDelta = (
  row: CompareRow
): { readonly text: string; readonly cls: string | false } => {
  if (typeof row.before === "number" && typeof row.after === "number") {
    const diff = row.after - row.before
    const text = formatSignedDelta(diff, row.unit)
    if (diff === 0) return { text, cls: false }
    const isGood = row.higherIsBetter === false ? diff < 0 : diff > 0
    return { text, cls: isGood ? "ev-delta-pos" : "ev-delta-neg" }
  }
  if (row.before === row.after) {
    return { text: "—", cls: false }
  }
  return { text: "Changed", cls: false }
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

    return h.section.class("ev-panel").children(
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
      h.div.class("ev-table-wrap").children(
        h.table.class("ev-table").children(
          h.thead.children(
            model.mode === "side-by-side"
              ? h.tr.children(
                  h.th("Metric"),
                  h.th.class("ev-num").children(beforeLabel),
                  h.th.class("ev-num").children(afterLabel),
                  h.th.class("ev-num").children("Delta")
                )
              : h.tr.children(
                  h.th("Metric"),
                  h.th
                    .class("ev-num")
                    .children(
                      model.overlaySide === "before" ? beforeLabel : afterLabel
                    ),
                  h.th.class("ev-num").children("Delta")
                )
          ),
          h.tbody.children(
            ...block.rows.map((row) => {
              const delta = computeDelta(row)
              if (model.mode === "side-by-side") {
                return h.tr.children(
                  h.td(row.label),
                  h.td
                    .class("ev-num")
                    .children(formatCellValue(row.before, row.unit)),
                  h.td
                    .class("ev-num")
                    .children(formatCellValue(row.after, row.unit)),
                  h.td.class("ev-num", delta.cls).children(delta.text)
                )
              }
              const activeVal =
                model.overlaySide === "before" ? row.before : row.after
              return h.tr.children(
                h.td(row.label),
                h.td
                  .class("ev-num")
                  .children(formatCellValue(activeVal, row.unit)),
                h.td.class("ev-num", delta.cls).children(delta.text)
              )
            })
          )
        )
      )
    )
  }
})
