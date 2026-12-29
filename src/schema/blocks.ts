import { BigDecimal, DateTime, Option } from "effect"
import * as Schema from "effect/Schema"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import { calculate, chartSeries, startValues } from "../core/decision.js"
import { endingIssue } from "../core/waterfall.js"
import {
  ConnectedBlockSchema,
  LinkedBlockSchema,
  RequestsBlockSchema,
  ScatterBlockSchema
} from "./analysis.js"
import { RatesBlockSchema, VariantsBlockSchema } from "./comparisons.js"
import { FigureBlockSchema } from "./figure.js"
import {
  FlowBlockSchema,
  IllustrationBlockSchema,
  MapBlockSchema,
  SimulationBlockSchema
} from "./scenes.js"
import {
  BadgeSchema,
  CalloutSchema,
  FileCategorySchema,
  FileStatusSchema,
  SERIES_COLORS,
  ToneSchema
} from "./common.js"

/* ---------- 1. GRAPH ---------- */
export const GraphGroupSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String
})
export type GraphGroup = typeof GraphGroupSchema.Type

export const GraphNodeSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  ariaLabel: Schema.optional(Schema.String),
  sub: Schema.optional(Schema.String),
  group: Schema.optional(Schema.String),
  tone: Schema.optional(ToneSchema),
  desc: Schema.optional(Schema.String),
  path: Schema.optional(Schema.String)
})
export type GraphNode = typeof GraphNodeSchema.Type

export const GraphEdgeSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  label: Schema.optional(Schema.String),
  style: Schema.optional(Schema.Literals(["solid", "dashed"])),
  tone: Schema.optional(ToneSchema)
})
export type GraphEdge = typeof GraphEdgeSchema.Type

export const GraphBlockSchema = Schema.TaggedStruct("Graph", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  ariaLabel: Schema.String,
  groups: Schema.optional(Schema.Array(GraphGroupSchema)),
  nodes: Schema.Array(GraphNodeSchema),
  edges: Schema.Array(GraphEdgeSchema),
  badges: Schema.optional(Schema.Array(BadgeSchema))
})
export type GraphBlock = typeof GraphBlockSchema.Type

/* ---------- 2. SEQUENCE ---------- */
export const SequenceActorSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  sub: Schema.optional(Schema.String)
})
export type SequenceActor = typeof SequenceActorSchema.Type

export const SequenceStepSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  label: Schema.String,
  kind: Schema.optional(
    Schema.Literals(["sync", "async", "return", "self", "note"])
  ),
  tone: Schema.optional(ToneSchema),
  detail: Schema.optional(Schema.String)
})
export type SequenceStep = typeof SequenceStepSchema.Type

export const SequenceBlockSchema = Schema.TaggedStruct("Sequence", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  ariaLabel: Schema.String,
  actors: Schema.Array(SequenceActorSchema),
  steps: Schema.Array(SequenceStepSchema)
})
export type SequenceBlock = typeof SequenceBlockSchema.Type

/* ---------- 3. FSM ---------- */
export const FsmStateSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  tone: Schema.optional(ToneSchema),
  desc: Schema.optional(Schema.String)
})
export type FsmState = typeof FsmStateSchema.Type

export const FsmTransitionSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  event: Schema.String,
  guard: Schema.optional(Schema.String),
  action: Schema.optional(Schema.String)
})
export type FsmTransition = typeof FsmTransitionSchema.Type

export const FsmBlockSchema = Schema.TaggedStruct("Fsm", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  ariaLabel: Schema.String,
  initial: Schema.String,
  states: Schema.Array(FsmStateSchema),
  transitions: Schema.Array(FsmTransitionSchema)
})
export type FsmBlock = typeof FsmBlockSchema.Type

/* ---------- 4. CHART ---------- */
export const ChartTypeSchema = Schema.Literals([
  "bar",
  "hbar",
  "grouped",
  "stacked",
  "line",
  "area",
  "waterfall",
  "sparkline"
])
export type ChartType = typeof ChartTypeSchema.Type

export const ChartSeriesSchema = Schema.Struct({
  name: Schema.String,
  values: Schema.Array(Schema.NullOr(Schema.Finite))
})
export type ChartSeries = typeof ChartSeriesSchema.Type

export const ChartReferenceLineSchema = Schema.Struct({
  value: Schema.Finite,
  label: Schema.optional(Schema.String)
})
export type ChartReferenceLine = typeof ChartReferenceLineSchema.Type

export const ChartEndingSchema = Schema.Struct({
  value: Schema.Finite,
  label: Schema.optional(Schema.NonEmptyString)
}).annotate({
  description:
    'The balance that a waterfall ends at, which has to match the sum of its values. The chart draws it as a last bar from zero, called "End" unless label says otherwise. In a Playground, give the balance at the starting inputs.'
})
export type ChartEnding = typeof ChartEndingSchema.Type

const chartAxes = {
  ariaLabel: Schema.String,
  chartType: ChartTypeSchema,
  unit: Schema.optional(Schema.String),
  xScale: Schema.optional(Schema.Literal("time")),
  categories: Schema.Array(Schema.String),
  ending: Schema.optional(ChartEndingSchema)
}

export const PlaygroundChartSeriesSchema = Schema.Struct({
  name: Schema.String,
  values: Schema.Array(
    Schema.Union([Schema.Finite, Schema.String, Schema.Null])
  )
})
export type PlaygroundChartSeries = typeof PlaygroundChartSeriesSchema.Type

const linkedChart = Schema.Struct({
  ...chartAxes,
  series: Schema.Array(PlaygroundChartSeriesSchema),
  referenceLine: Schema.optional(
    Schema.Struct({
      value: Schema.Union([Schema.Finite, Schema.String]),
      label: Schema.optional(Schema.String)
    })
  )
})

const chartData = Schema.makeFilter<typeof linkedChart.Type>(
  ({ chartType, xScale, categories, series, ending }) => {
    if (series.length > SERIES_COLORS) {
      return `A chart has ${String(SERIES_COLORS)} colours, one for each series, and this one has ${String(series.length)} series. Add the smallest up as "Other", or split them over two charts.`
    }
    if (ending !== undefined && chartType !== "waterfall") {
      return "Only a waterfall has an ending"
    }
    if (series.some((s) => s.values.length > categories.length)) {
      return "Every chart value needs a category"
    }
    if (
      chartType === "waterfall" &&
      (series.length !== 1 ||
        series[0]?.values.length !== categories.length ||
        series[0].values.includes(null))
    ) {
      return "A waterfall needs one series with a value at every step"
    }
    if (ending !== undefined && categories.length === 0) {
      return "A waterfall with an ending needs an opening balance as its first value"
    }
    if (xScale === "time") {
      if (
        chartType !== "line" &&
        chartType !== "area" &&
        chartType !== "sparkline"
      ) {
        return "Time scales require a line, area or sparkline chart"
      }
      if (categories.length === 0) return "A time scale needs a date"
      for (const [i, label] of categories.entries()) {
        const date = DateTime.make(label)
        if (
          !/^\d{4}-\d{2}-\d{2}$/u.test(label) ||
          Option.isNone(date) ||
          DateTime.formatIsoDateUtc(date.value) !== label ||
          label <= (categories[i - 1] ?? "")
        ) {
          return {
            path: ["categories", i],
            issue: "Use valid, strictly increasing YYYY-MM-DD dates"
          }
        }
      }
    }
    return undefined
  }
)

export const PlaygroundLinkedChartSchema = linkedChart.check(chartData)
export type PlaygroundLinkedChart = typeof PlaygroundLinkedChartSchema.Type

export const ChartBlockSchema = Schema.TaggedStruct("Chart", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  ...chartAxes,
  series: Schema.Array(ChartSeriesSchema),
  referenceLine: Schema.optional(ChartReferenceLineSchema),
  source: Schema.optional(Schema.String)
}).check(
  chartData,
  Schema.makeFilter(({ chartType, categories, series, ending }) =>
    chartType === "waterfall"
      ? endingIssue(categories, series[0]?.values ?? [], ending)
      : undefined
  )
)
export type ChartBlock = typeof ChartBlockSchema.Type

/* ---------- 5. PLAYGROUND ---------- */
export const PlaygroundSelectOptionSchema = Schema.Struct({
  label: Schema.String,
  value: Schema.Union([Schema.String, Schema.Finite])
})
export type PlaygroundSelectOption = typeof PlaygroundSelectOptionSchema.Type

export const PlaygroundRangeControlSchema = Schema.TaggedStruct("Range", {
  id: Schema.String,
  label: Schema.String,
  min: Schema.Finite,
  max: Schema.Finite,
  step: Schema.optional(Schema.Finite),
  value: Schema.Finite,
  unit: Schema.optional(Schema.String)
})
export type PlaygroundRangeControl = typeof PlaygroundRangeControlSchema.Type

export const PlaygroundToggleControlSchema = Schema.TaggedStruct("Toggle", {
  id: Schema.String,
  label: Schema.String,
  value: Schema.Boolean
})
export type PlaygroundToggleControl = typeof PlaygroundToggleControlSchema.Type

export const PlaygroundSelectControlSchema = Schema.TaggedStruct("Select", {
  id: Schema.String,
  label: Schema.String,
  display: Schema.optionalKey(Schema.Literal("radio")),
  options: Schema.Array(PlaygroundSelectOptionSchema),
  value: Schema.optional(Schema.Union([Schema.String, Schema.Finite]))
})
export type PlaygroundSelectControl = typeof PlaygroundSelectControlSchema.Type

export const PlaygroundControlSchema = Schema.Union([
  PlaygroundRangeControlSchema,
  PlaygroundToggleControlSchema,
  PlaygroundSelectControlSchema
])
export type PlaygroundControl = typeof PlaygroundControlSchema.Type

export const PlaygroundPresetSchema = Schema.Struct({
  label: Schema.String,
  values: Schema.Record(
    Schema.String,
    Schema.Union([Schema.Finite, Schema.Boolean, Schema.String])
  )
})
export type PlaygroundPreset = typeof PlaygroundPresetSchema.Type

export const PlaygroundOutputSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  expr: Schema.String,
  unit: Schema.optional(Schema.String),
  format: Schema.optional(Schema.Literals(["number", "percent", "delta"])),
  higherIsBetter: Schema.optional(Schema.Boolean),
  note: Schema.optional(Schema.String)
})
export type PlaygroundOutput = typeof PlaygroundOutputSchema.Type

const formula = Schema.Union([Schema.Finite, Schema.NonEmptyString])
export const PlaygroundDecisionSchema = Schema.Struct({
  cost: formula,
  costUnit: Schema.NonEmptyString,
  budget: Schema.Finite,
  result: formula,
  resultUnit: Schema.NonEmptyString,
  target: Schema.Finite,
  assumption: Schema.optional(Schema.String)
})
export type PlaygroundDecision = typeof PlaygroundDecisionSchema.Type

const playground = Schema.TaggedStruct("Playground", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  controls: Schema.Array(PlaygroundControlSchema),
  presets: Schema.optional(Schema.Array(PlaygroundPresetSchema)),
  decision: Schema.optional(PlaygroundDecisionSchema),
  outputs: Schema.Array(PlaygroundOutputSchema),
  feedback: Schema.optionalKey(
    Schema.Array(Schema.Struct({ when: Schema.String, text: Schema.String }))
  ),
  chart: Schema.optional(PlaygroundLinkedChartSchema)
})

/** Formulas have no values yet, so the inputs that the reader starts from decide. */
const startingEndingIssue = (
  block: typeof playground.Type
): string | undefined => {
  const { chart } = block
  if (chart?.chartType !== "waterfall") return undefined
  const { scope } = calculate(block, startValues(block))
  const values = chartSeries(chart, scope)[0]?.values ?? []
  return endingIssue(chart.categories, values, chart.ending)
}

export const PlaygroundBlockSchema = playground.check(
  Schema.makeFilter(startingEndingIssue),
  Schema.makeFilter(({ controls, outputs, presets, decision }) => {
    if (!decision) return true
    if (!presets || presets.length < 2)
      return "A decision needs at least two presets."
    const ids = [...controls, ...outputs].map(({ id }) => id)
    if (
      new Set(ids).size !== ids.length ||
      new Set(presets.map((p) => p.label)).size !== presets.length
    )
      return "Give each control and output its own id and each preset its own name."
    const keys = Object.keys(presets[0]?.values ?? {})
    if (
      !keys.length ||
      presets.some(
        (p) =>
          Object.keys(p.values).length !== keys.length ||
          keys.some((k) => !Object.hasOwn(p.values, k))
      )
    )
      return "Give every decision preset the same set of controls."
    if (
      decision.assumption !== undefined &&
      (keys.includes(decision.assumption) ||
        !controls.some(
          (c) => Predicate.isTagged(c, "Select") && c.id === decision.assumption
        ))
    )
      return "Use a Select outside the presets for the changing assumption."
    if (keys.some((key) => !controls.some((c) => c.id === key)))
      return "Each preset key must name a control."
    for (const control of controls) {
      const values = keys.includes(control.id)
        ? presets.map((p) => p.values[control.id])
        : []
      const valid = Match.value(control).pipe(
        Match.tagsExhaustive({
          Toggle: () => values.every((value) => typeof value === "boolean"),
          Select: ({ id, options, value }) => {
            const choices = options.map((o) => o.value)
            return (
              choices.length >= (id === decision.assumption ? 2 : 1) &&
              new Set(choices.map(String)).size === choices.length &&
              (value === undefined || choices.includes(value)) &&
              values.every(
                (v) =>
                  v !== undefined &&
                  typeof v !== "boolean" &&
                  choices.includes(v)
              )
            )
          },
          Range: ({ value, min, max, step = 1 }) =>
            step > 0 &&
            [value, ...values].every(
              (v) =>
                typeof v === "number" &&
                v >= min &&
                v <= max &&
                BigDecimal.isZero(
                  BigDecimal.remainderUnsafe(
                    BigDecimal.subtract(
                      BigDecimal.fromNumberUnsafe(v),
                      BigDecimal.fromNumberUnsafe(min)
                    ),
                    BigDecimal.fromNumberUnsafe(step)
                  )
                )
            )
        })
      )
      if (!valid)
        return `Use distinct, selectable values for ${control.id} and its presets.`
    }
    return true
  })
)
export type PlaygroundBlock = typeof PlaygroundBlockSchema.Type

/* ---------- 6. COMPARE ---------- */
export const CompareRowSchema = Schema.Struct({
  label: Schema.String,
  before: Schema.Union([Schema.Finite, Schema.String]),
  after: Schema.Union([Schema.Finite, Schema.String]),
  unit: Schema.optional(Schema.String),
  showRelativeChange: Schema.optional(Schema.Boolean),
  higherIsBetter: Schema.optional(Schema.Boolean)
}).check(
  Schema.makeFilter(({ before, after, showRelativeChange }) =>
    showRelativeChange &&
    (typeof before !== "number" || typeof after !== "number")
      ? "Relative change needs numeric before and after values"
      : undefined
  )
)
export type CompareRow = typeof CompareRowSchema.Type

export const CompareBlockSchema = Schema.TaggedStruct("Compare", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  beforeLabel: Schema.optional(Schema.String),
  afterLabel: Schema.optional(Schema.String),
  defaultMode: Schema.optional(Schema.Literals(["side-by-side", "overlay"])),
  rows: Schema.Array(CompareRowSchema)
})
export type CompareBlock = typeof CompareBlockSchema.Type

/* ---------- 7. STEPPER ---------- */
export const StepperItemSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  summary: Schema.String,
  code: Schema.optional(Schema.String),
  lang: Schema.optional(Schema.String),
  callout: Schema.optional(CalloutSchema)
})
export type StepperItem = typeof StepperItemSchema.Type

export const StepperBlockSchema = Schema.TaggedStruct("Stepper", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  steps: Schema.Array(StepperItemSchema)
})
export type StepperBlock = typeof StepperBlockSchema.Type

/* ---------- 8. PANEL ---------- */
export const PanelBlockSchema = Schema.TaggedStruct("Panel", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  badges: Schema.optional(Schema.Array(BadgeSchema)),
  paragraphs: Schema.optional(Schema.Array(Schema.String)),
  code: Schema.optional(Schema.String),
  lang: Schema.optional(Schema.String),
  callout: Schema.optional(CalloutSchema),
  checklist: Schema.optional(Schema.Array(Schema.String))
})
export type PanelBlock = typeof PanelBlockSchema.Type

/* ---------- 9. PR WORKBENCH ---------- */
export const DiffCommentSchema = Schema.Struct({
  /** Left out for a comment on the whole file, or on lines that a later commit changed. */
  line: Schema.optional(Schema.Finite),
  side: Schema.Literals(["old", "new"]),
  author: Schema.optional(Schema.String),
  text: Schema.String
})
export type DiffComment = typeof DiffCommentSchema.Type

export const PrFileSchema = Schema.Struct({
  filename: Schema.String,
  category: FileCategorySchema,
  status: FileStatusSchema,
  additions: Schema.Finite,
  deletions: Schema.Finite,
  lang: Schema.optional(Schema.String),
  patch: Schema.String,
  note: Schema.optional(Schema.String),
  comments: Schema.optional(Schema.Array(DiffCommentSchema))
})
export type PrFile = typeof PrFileSchema.Type

export const PrGraphSchema = Schema.Struct({
  nodes: Schema.Array(GraphNodeSchema),
  edges: Schema.Array(GraphEdgeSchema)
})
export type PrGraph = typeof PrGraphSchema.Type

export const PrWorkbenchBlockSchema = Schema.TaggedStruct("PrWorkbench", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  author: Schema.optional(Schema.String),
  branch: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.Array(Schema.String)),
  graph: Schema.optional(PrGraphSchema),
  files: Schema.Array(PrFileSchema),
  checklist: Schema.optional(Schema.Array(Schema.String))
})
export type PrWorkbenchBlock = typeof PrWorkbenchBlockSchema.Type

/* ---------- UNION ---------- */
export const VisualBlockSchema = Schema.Union([
  GraphBlockSchema,
  SequenceBlockSchema,
  FsmBlockSchema,
  ChartBlockSchema,
  RatesBlockSchema,
  ScatterBlockSchema,
  ConnectedBlockSchema,
  RequestsBlockSchema,
  LinkedBlockSchema,
  FigureBlockSchema,
  IllustrationBlockSchema,
  FlowBlockSchema,
  MapBlockSchema,
  SimulationBlockSchema,
  VariantsBlockSchema,
  PlaygroundBlockSchema,
  CompareBlockSchema,
  StepperBlockSchema,
  PanelBlockSchema,
  PrWorkbenchBlockSchema
])
export type VisualBlock = typeof VisualBlockSchema.Type
