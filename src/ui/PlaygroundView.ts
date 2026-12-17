import * as Html from "effect/ui/html/Html"
import { RadioGroup } from "effect/ui/kit"
import * as UiSchema from "effect/ui/UiSchema"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"
import * as Option from "effect/Option"
import { evalExpr } from "../core/expr.js"
import { atBoundary, calculate, decide } from "../core/decision.js"
import type { Inputs } from "../core/decision.js"
import { ChartBlockSchema, PlaygroundBlockSchema } from "../schema/blocks.js"
import type {
  ChartBlock,
  PlaygroundBlock,
  PlaygroundOutput
} from "../schema/blocks.js"
import { ChartView } from "./ChartView.js"
import { ScenarioCopy } from "./ScenarioCopy.js"
import {
  deltaClass,
  difference,
  formatMeasurement,
  formatSignedDelta
} from "./helpers.js"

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
  selected: Schema.NullOr(Schema.Finite),
  resets: Schema.Finite
})

const PlaygroundMessage = UiSchema.TaggedEnum({
  SetNumber: { id: Schema.String, value: Schema.Finite },
  ToggleBool: { id: Schema.String },
  SetSelect: {
    id: Schema.String,
    value: Schema.Union([Schema.String, Schema.Finite])
  },
  ApplyPreset: { index: Schema.Finite },
  Reset: {}
})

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
    const cls = deltaClass(value, output.higherIsBetter)
    return { text: formatSignedDelta(value, output.unit), cls }
  }
  if (output.format === "percent") {
    return { text: formatMeasurement(value, output.unit ?? "%"), cls: false }
  }
  return { text: formatMeasurement(value, output.unit), cls: false }
}

const decisionText = (block: PlaygroundBlock, inputs: Inputs) => {
  const goal = block.decision
  if (!goal) return []
  const result = decide(block, goal, inputs)
  if (!result) return ["Check the preset calculations before choosing a plan."]
  const { best, alternative, cheapest, reversal } = result
  const cost = (n: number) => formatMeasurement(n, goal.costUnit)
  const outcome = (n: number) => formatMeasurement(n, goal.resultUnit)
  const describe = (c: { label: string; cost: number; result: number }) =>
    `${c.label} (${outcome(c.result)} for ${cost(c.cost)})`
  const lines = [
    `Goal: at least ${outcome(goal.target)} within ${cost(goal.budget)}.`,
    !best
      ? "Every listed plan exceeds the budget."
      : best.result >= goal.target
        ? `Lowest cost to reach the goal: ${describe(best)}.`
        : `Best attainable among these plans: ${describe(best)}.`
  ]
  if (alternative) {
    const tied =
      best &&
      alternative.cost === best.cost &&
      alternative.result === best.result
    lines.push(
      `${tied ? "Tied" : "Next best within budget"}: ${describe(alternative)}.`
    )
  }
  if (!cheapest)
    lines.push(
      "Even with a larger budget, none of these plans reaches the goal."
    )
  else if (cheapest.cost > goal.budget)
    lines.push(
      `The smallest increase is ${cost(difference(cheapest.cost, goal.budget))} for ${describe(cheapest)}.`
    )
  if (reversal)
    lines.push(
      `${reversal.assumption} at ${reversal.label} changes the pick to ${describe(reversal.best)}.`
    )
  return lines
}

const inputText = (block: PlaygroundBlock, values: Inputs) =>
  block.controls.map((c) => {
    const value = values[c.id]
    const label = Match.value(c).pipe(
      Match.tagsExhaustive({
        Select: (control) =>
          control.options.find((opt) => opt.value === value)?.label,
        Toggle: () => (value ? "Yes" : "No"),
        Range: (control) =>
          typeof value === "number"
            ? formatMeasurement(value, control.unit)
            : undefined
      })
    )
    return `${c.label}: ${label ?? "Unavailable"}`
  })

const PlaygroundDef = Html.component({
  name: "PlaygroundView",
  props: PlaygroundPropsSchema,
  model: PlaygroundModelSchema,
  message: PlaygroundMessage
})

export const PlaygroundView = PlaygroundDef.make({
  init: ($) => ({
    values: buildInitialValues($.props.block),
    selected: null,
    resets: 0
  }),
  update: {
    SetNumber: ($, { id, value }) =>
      $.evolve({
        selected: null,
        values: (prev) => ({ ...prev, [id]: value })
      }),
    ToggleBool: ($, { id }) =>
      $.evolve({
        selected: null,
        values: (prev) => ({ ...prev, [id]: prev[id] !== true })
      }),
    SetSelect: ($, { id, value }) =>
      $.evolve({
        selected: null,
        values: (prev) => ({ ...prev, [id]: value })
      }),
    ApplyPreset: ($, { index }) => {
      const preset = $.props.block.presets?.[index]
      if (preset === undefined) return $.model
      return $.evolve({
        selected: index,
        values: (prev) => ({ ...prev, ...preset.values })
      })
    },
    Reset: ($) =>
      $.evolve({
        values: buildInitialValues($.props.block),
        selected: null,
        resets: (count) => count + 1
      })
  },
  view: (h, model) => {
    const { block } = h.props
    const presets = block.presets ?? []
    const active =
      model.selected !== null
        ? presets[model.selected]
        : block.decision &&
          presets.find((p) =>
            Object.entries(p.values).every(
              ([id, value]) => value === model.values[id]
            )
          )

    const { scope: evalScope, outputs } = calculate(block, model.values)
    const evaluatedOutputs = outputs.map(({ out, val }) => ({
      out,
      formatted: formatOutput(out, val)
    }))
    const decision = decisionText(block, model.values)

    const feedback = block.feedback?.filter(({ when }) => {
      const result = evalExpr(when, evalScope)
      return Number.isFinite(result) && result !== 0
    })
    const scenario = [
      block.title,
      ...(active ? [`Preset: ${active.label}`] : []),
      ...inputText(block, model.values),
      ...evaluatedOutputs.map(
        ({ out, formatted }) => `${out.label}: ${formatted.text}`
      ),
      ...(feedback ?? []).map(({ text }) => text),
      ...decision
    ].join("\n")
    const chart = block.chart
    const referenceLine = chart?.referenceLine && {
      ...chart.referenceLine,
      value: evalExpr(chart.referenceLine.value, evalScope)
    }
    const linkedChartBlock: ChartBlock | undefined =
      chart &&
      Option.getOrUndefined(
        ChartBlockSchema.makeOption({
          title: chart.ariaLabel,
          ariaLabel: chart.ariaLabel,
          chartType: chart.chartType,
          xScale: chart.xScale,
          categories: chart.categories,
          series: chart.series.map(({ name, values }) => ({
            name,
            values: values.map((value) => {
              if (typeof value !== "string") return value
              const reading = evalExpr(value, evalScope)
              return referenceLine
                ? atBoundary(reading, referenceLine.value)
                : reading
            })
          })),
          unit: chart.unit,
          referenceLine
        })
      )

    return h.section.class("ev-panel").children(
      h.div
        .class("ev-panel-head ev-trial-head")
        .children(
          h.div.children(
            h.h2.class("ev-title").children(block.title),
            block.subtitle !== undefined &&
              h.p.class("ev-sub").children(block.subtitle)
          ),
          (block.controls.length > 0 || presets.length > 0) &&
            h.button
              .class("ev-action")
              .attr("type", "button")
              .on("click", PlaygroundMessage.Reset())
              .children("Reset")
        ),
      presets.length > 0 &&
        h.div.class("ev-toolbar").children(
          h.div.class("ev-toolbar-group").children(
            ...presets.map((preset, idx) =>
              h.button
                .class("ev-chip")
                .attr("type", "button")
                .attr("aria-pressed", active === preset ? "true" : "false")
                .on("click", PlaygroundMessage.ApplyPreset({ index: idx }))
                .children(preset.label)
            )
          )
        ),
      block.controls.length > 0 &&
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
                        h.strong(formatMeasurement(numVal, rangeCtrl.unit))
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
                  return h.button
                    .class("ev-toggle")
                    .attrs({
                      type: "button",
                      "aria-pressed": boolVal ? "true" : "false"
                    })
                    .on(
                      "click",
                      PlaygroundMessage.ToggleBool({ id: toggleCtrl.id })
                    )
                    .children(toggleCtrl.label)
                },
                Select: (selectCtrl) => {
                  const current =
                    model.values[selectCtrl.id] ??
                    selectCtrl.value ??
                    selectCtrl.options[0]?.value ??
                    ""
                  const { id, options, label } = selectCtrl
                  if (selectCtrl.display === "radio") {
                    const items = options.map((_, i) => ({ value: String(i) }))
                    const selected = options.findIndex(
                      (opt) => opt.value === current
                    )
                    return h.div.class("ev-choice-field").children(
                      h.span.class("ev-field-label").id(domId).children(label),
                      RadioGroup(h, {
                        key: domId,
                        props: { items, value: items[selected]?.value ?? null },
                        onEmit: {
                          Picked: ({ value }) => {
                            const option = options[Number(value)]
                            return (
                              option &&
                              PlaygroundMessage.SetSelect({
                                id,
                                value: option.value
                              })
                            )
                          }
                        },
                        view: (group) =>
                          group
                            .root(
                              h.div
                                .class("ev-choices")
                                .attr("aria-labelledby", domId)
                            )
                            .children(
                              ...options.map((opt, i) =>
                                group
                                  .radio({
                                    element: h.button,
                                    value: String(i)
                                  })
                                  .children(opt.label)
                              )
                            )
                      })
                    )
                  }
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
                        PlaygroundMessage.SetSelect({
                          id,
                          value:
                            options.find((opt) => String(opt.value) === value)
                              ?.value ?? value
                        })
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
        .class("ev-result")
        .attr("aria-live", "polite")
        .attr("aria-atomic", "true")
        .children(
          h.dl.class("ev-kpis").children(
            ...evaluatedOutputs.map(({ out, formatted }) => {
              return h.div
                .class("ev-kpi")
                .children(
                  h.dt.class("ev-kpi-label").children(out.label),
                  h.dd
                    .class("ev-kpi-val", formatted.cls)
                    .children(formatted.text),
                  out.note !== undefined &&
                    h.dd.class("ev-kpi-note").children(out.note)
                )
            })
          ),
          feedback !== undefined &&
            feedback.length > 0 &&
            h.p.children(feedback.map(({ text }) => text).join(" ")),
          ...decision.map((line, i) =>
            h.p.children(i === 1 ? h.strong(line) : line)
          )
        ),
      chart &&
        linkedChartBlock === undefined &&
        h.p
          .attr("role", "status")
          .children("The chart needs a valid number for each calculation."),
      linkedChartBlock !== undefined
        ? ChartView(h, {
            key: `linked-chart-${model.resets}`,
            props: { block: linkedChartBlock, embedded: true, scenario }
          })
        : ScenarioCopy(h, {
            key: `copy-${model.resets}`,
            props: { text: scenario }
          })
    )
  }
})
