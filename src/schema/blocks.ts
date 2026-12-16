import * as Schema from "effect/Schema"
import {
  BadgeSchema,
  CalloutSchema,
  FileCategorySchema,
  FileStatusSchema,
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
  style: Schema.optional(Schema.Literals(["solid", "dashed"]))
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
  values: Schema.Array(Schema.Finite)
})
export type ChartSeries = typeof ChartSeriesSchema.Type

export const ChartReferenceLineSchema = Schema.Struct({
  value: Schema.Finite,
  label: Schema.optional(Schema.String)
})
export type ChartReferenceLine = typeof ChartReferenceLineSchema.Type

export const ChartBlockSchema = Schema.TaggedStruct("Chart", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  ariaLabel: Schema.String,
  chartType: ChartTypeSchema,
  unit: Schema.optional(Schema.String),
  categories: Schema.Array(Schema.String),
  series: Schema.Array(ChartSeriesSchema),
  referenceLine: Schema.optional(ChartReferenceLineSchema),
  source: Schema.optional(Schema.String)
})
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
  note: Schema.optional(Schema.String)
})
export type PlaygroundOutput = typeof PlaygroundOutputSchema.Type

export const PlaygroundChartSeriesSchema = Schema.Struct({
  name: Schema.String,
  values: Schema.Array(Schema.Union([Schema.Finite, Schema.String]))
})
export type PlaygroundChartSeries = typeof PlaygroundChartSeriesSchema.Type

export const PlaygroundLinkedChartSchema = Schema.Struct({
  ariaLabel: Schema.String,
  chartType: ChartTypeSchema,
  unit: Schema.optional(Schema.String),
  categories: Schema.Array(Schema.String),
  series: Schema.Array(PlaygroundChartSeriesSchema),
  referenceLine: Schema.optional(
    Schema.Struct({
      value: Schema.Union([Schema.Finite, Schema.String]),
      label: Schema.optional(Schema.String)
    })
  )
})
export type PlaygroundLinkedChart = typeof PlaygroundLinkedChartSchema.Type

export const PlaygroundBlockSchema = Schema.TaggedStruct("Playground", {
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  controls: Schema.Array(PlaygroundControlSchema),
  presets: Schema.optional(Schema.Array(PlaygroundPresetSchema)),
  outputs: Schema.Array(PlaygroundOutputSchema),
  feedback: Schema.optionalKey(
    Schema.Array(Schema.Struct({ when: Schema.String, text: Schema.String }))
  ),
  chart: Schema.optional(PlaygroundLinkedChartSchema)
})
export type PlaygroundBlock = typeof PlaygroundBlockSchema.Type

/* ---------- 6. COMPARE ---------- */
export const CompareRowSchema = Schema.Struct({
  label: Schema.String,
  before: Schema.Union([Schema.Finite, Schema.String]),
  after: Schema.Union([Schema.Finite, Schema.String]),
  unit: Schema.optional(Schema.String),
  higherIsBetter: Schema.optional(Schema.Boolean)
})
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
  line: Schema.Finite,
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
  PlaygroundBlockSchema,
  CompareBlockSchema,
  StepperBlockSchema,
  PanelBlockSchema,
  PrWorkbenchBlockSchema
])
export type VisualBlock = typeof VisualBlockSchema.Type
