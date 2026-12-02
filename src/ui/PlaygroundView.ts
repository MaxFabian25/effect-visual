import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import { evalExpr } from "../core/expr.js"
import { ChartBlockSchema, PlaygroundBlockSchema } from "../schema/blocks.js"
import type {
  ChartBlock,
  PlaygroundBlock,
  PlaygroundOutput
} from "../schema/blocks.js"
import { ChartView } from "./ChartView.js"
import { formatNumber, formatSignedDelta } from "./helpers.js"

const PlaygroundValueSchema = Schema.Union([
  Schema.Finite,
  Schema.Boolean,
  Schema.String
])
type PlaygroundValue = typeof PlaygroundValueSchema.Type

const PlaygroundPropsSchema = Schema.Struct({
  block: PlaygroundBlockSchema
})

const PlaygroundModelSchema = Schema.Struct({
  values: Schema.Record(Schema.String, PlaygroundValueSchema),
  activePreset: Schema.String
})

const PlaygroundMessage = UiSchema.TaggedEnum({
  SetNumber: { id: Schema.String, value: Schema.Finite },
  ToggleBool: { id: Schema.String },
  SetSelect: { id: Schema.String, value: Schema.String },
  ApplyPreset: { index: Schema.Finite },
  Reset: {}
})

const isSelectControl = Predicate.isTagged("Select")

const buildInitialValues = (
  block: PlaygroundBlock
): Record<string, PlaygroundValue> => {
  const out: Record<string, PlaygroundValue> = {}
  for (const ctrl of block.controls) {
    out[ctrl.id] = Match.value(ctrl).pipe(
      Match.tagsExhaustive({
        Range: (c) => c.value,
        Toggle: (c) => c.value,
        Select: (c) => c.value ?? c.options[0]?.value ?? ""
      })
    )
  }
  return out
}

const formatOutput = (
  output: PlaygroundOutput,
  value: number
): { readonly text: string; readonly cls: string | false } => {
  if (!Number.isFinite(value)) return { text: "—", cls: false }
  if (output.format === "delta") {
    const cls = value > 0 ? "ev-delta-pos" : value < 0 ? "ev-delta-neg" : false
    return { text: formatSignedDelta(value, output.unit), cls }
  }
  if (output.format === "percent") {
    return { text: formatNumber(value, output.unit ?? "%"), cls: false }
  }
  return { text: formatNumber(value, output.unit), cls: false }
}

const resolveFinite = (
  expr: number | string,
  vars: Readonly<Record<string, PlaygroundValue>>
): number => {
  const v = typeof expr === "number" ? expr : evalExpr(expr, vars)
  return Number.isFinite(v) ? v : 0
}

const PlaygroundDef = Html.component({
  name: "PlaygroundView",
  props: PlaygroundPropsSchema,
  model: PlaygroundModelSchema,
  message: PlaygroundMessage
})

export const PlaygroundView = PlaygroundDef.make({
  init: ($) => ({
    values: buildInitialValues($.props.block),
    activePreset: ""
  }),
  update: {
    SetNumber: ($, { id, value }) =>
      $.evolve({
        values: (prev) => ({ ...prev, [id]: value }),
        activePreset: ""
      }),
    ToggleBool: ($, { id }) =>
      $.evolve({
        values: (prev) => ({ ...prev, [id]: prev[id] !== true }),
        activePreset: ""
      }),
    SetSelect: ($, { id, value }) => {
      const ctrl = $.props.block.controls.find(
        (c) => isSelectControl(c) && c.id === id
      )
      let nextVal: PlaygroundValue = value
      if (ctrl !== undefined && isSelectControl(ctrl)) {
        const matched = ctrl.options.find((opt) => String(opt.value) === value)
        if (matched !== undefined) {
          nextVal = matched.value
        }
      }
      return $.evolve({
        values: (prev) => ({ ...prev, [id]: nextVal }),
        activePreset: ""
      })
    },
    ApplyPreset: ($, { index }) => {
      const preset = $.props.block.presets?.[index]
      if (preset === undefined) return $.model
      return $.evolve({
        values: (prev) => ({ ...prev, ...preset.values }),
        activePreset: preset.label
      })
    },
    Reset: ($) =>
      $.evolve({
        values: buildInitialValues($.props.block),
        activePreset: ""
      })
  },
  view: (h, model) => {
    const { block } = h.props
    const presets = block.presets ?? []

    const evalScope: Record<string, number | boolean | string> = {
      ...model.values
    }
    const evaluatedOutputs = block.outputs.map((out) => {
      const val = evalExpr(out.expr, evalScope)
      if (Number.isFinite(val)) {
        evalScope[out.id] = val
      }
      return { out, val }
    })

    const linkedChartBlock: ChartBlock | undefined =
      block.chart !== undefined
        ? ChartBlockSchema.make({
            title: block.chart.ariaLabel,
            ariaLabel: block.chart.ariaLabel,
            chartType: block.chart.chartType,
            categories: block.chart.categories,
            series: block.chart.series.map((s) => ({
              name: s.name,
              values: s.values.map((v) => resolveFinite(v, evalScope))
            })),
            ...(block.chart.unit !== undefined
              ? { unit: block.chart.unit }
              : {}),
            ...(block.chart.referenceLine !== undefined
              ? {
                  referenceLine: {
                    value: resolveFinite(
                      block.chart.referenceLine.value,
                      evalScope
                    ),
                    ...(block.chart.referenceLine.label !== undefined
                      ? { label: block.chart.referenceLine.label }
                      : {})
                  }
                }
              : {})
          })
        : undefined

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
      presets.length > 0 &&
        h.div.class("ev-toolbar").children(
          h.div.class("ev-toolbar-group").children(
            ...presets.map((preset, idx) =>
              h.button
                .class("ev-chip")
                .attr("type", "button")
                .attr(
                  "aria-pressed",
                  model.activePreset === preset.label ? "true" : "false"
                )
                .on("click", PlaygroundMessage.ApplyPreset({ index: idx }))
                .children(preset.label)
            )
          ),
          h.div
            .class("ev-toolbar-group")
            .children(
              h.button
                .class("ev-btn")
                .attr("type", "button")
                .on("click", PlaygroundMessage.Reset())
                .children("Reset")
            )
        ),
      h.div.class("ev-controls").children(
        ...block.controls.map((ctrl, idx) => {
          const domId = h.id("ev-pg", idx)
          return Match.value(ctrl).pipe(
            Match.tagsExhaustive({
              Range: (rangeCtrl) => {
                const raw = model.values[rangeCtrl.id]
                const numVal = typeof raw === "number" ? raw : rangeCtrl.value
                return h.div.class("ev-field").children(
                  h.label
                    .class("ev-field-label")
                    .attr("for", domId)
                    .children(
                      h.span.children(rangeCtrl.label),
                      h.strong(formatNumber(numVal, rangeCtrl.unit))
                    ),
                  h.input
                    .attrs({
                      id: domId,
                      type: "range",
                      min: String(rangeCtrl.min),
                      max: String(rangeCtrl.max),
                      ...(rangeCtrl.step !== undefined
                        ? { step: String(rangeCtrl.step) }
                        : {})
                    })
                    .value(String(numVal))
                    .on("input", ({ value }) => {
                      const parsed = Number(value)
                      return Number.isFinite(parsed)
                        ? PlaygroundMessage.SetNumber({
                            id: rangeCtrl.id,
                            value: parsed
                          })
                        : undefined
                    })
                )
              },
              Toggle: (toggleCtrl) => {
                const boolVal = model.values[toggleCtrl.id] === true
                return h.div.class("ev-field").children(
                  h.span
                    .class("ev-field-label")
                    .id(domId)
                    .children(toggleCtrl.label),
                  h.button
                    .class("ev-btn")
                    .attrs({
                      type: "button",
                      "aria-labelledby": domId,
                      "aria-pressed": boolVal ? "true" : "false"
                    })
                    .on(
                      "click",
                      PlaygroundMessage.ToggleBool({ id: toggleCtrl.id })
                    )
                    .children(boolVal ? "On" : "Off")
                )
              },
              Select: (selectCtrl) => {
                const current =
                  model.values[selectCtrl.id] ??
                  selectCtrl.value ??
                  selectCtrl.options[0]?.value ??
                  ""
                return h.div.class("ev-field").children(
                  h.label
                    .class("ev-field-label")
                    .attr("for", domId)
                    .children(selectCtrl.label),
                  h.select
                    .class("ev-select")
                    .id(domId)
                    .value(String(current))
                    .on("change", ({ value }) =>
                      PlaygroundMessage.SetSelect({ id: selectCtrl.id, value })
                    )
                    .children(
                      ...selectCtrl.options.map((opt) =>
                        h.option
                          .attr("value", String(opt.value))
                          .children(opt.label)
                      )
                    )
                )
              }
            })
          )
        })
      ),
      h.div
        .class("ev-kpis")
        .attr("aria-live", "polite")
        .children(
          ...evaluatedOutputs.map(({ out, val }) => {
            const formatted = formatOutput(out, val)
            return h.div
              .class("ev-kpi")
              .children(
                h.div.class("ev-kpi-label").children(out.label),
                h.div
                  .class("ev-kpi-val", formatted.cls)
                  .children(formatted.text),
                out.note !== undefined &&
                  h.div.class("ev-kpi-note").children(out.note)
              )
          })
        ),
      linkedChartBlock !== undefined &&
        ChartView(h, {
          key: "linked-chart",
          props: { block: linkedChartBlock, embedded: true }
        })
    )
  }
})
