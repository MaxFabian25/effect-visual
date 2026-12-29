import { Match, Predicate } from "effect"
import type {
  PlaygroundBlock,
  PlaygroundDecision,
  PlaygroundLinkedChart
} from "../schema/blocks.js"
import { evalExpr, withoutNoise } from "./expr.js"

export type Inputs = Readonly<Record<string, string | number | boolean>>

export const startValues = ({
  controls
}: Pick<PlaygroundBlock, "controls">): Record<
  string,
  string | number | boolean
> =>
  Object.fromEntries(
    controls.map((control) => [
      control.id,
      Match.value(control).pipe(
        Match.tagsExhaustive({
          Range: ({ value }) => value,
          Toggle: ({ value }) => value,
          Select: ({ value, options }) => value ?? options[0]?.value ?? ""
        })
      )
    ])
  )

/** The series with a number for each formula, or NaN for one that fails. */
export const chartSeries = (
  { series }: Pick<PlaygroundLinkedChart, "series">,
  scope: Inputs
) =>
  series.map(({ name, values }) => ({
    name,
    values: values.map((value) =>
      typeof value === "string" ? withoutNoise(evalExpr(value, scope)) : value
    )
  }))

const atBoundary = (value: number, boundary: number) =>
  Number.isFinite(boundary) &&
  (!Number.isInteger(value) || !Number.isInteger(boundary)) &&
  Math.abs(value - boundary) <= Number.EPSILON * Math.abs(boundary)
    ? boundary
    : value

export const calculate = (block: PlaygroundBlock, values: Inputs) => {
  const scope = { ...values }
  const goal = block.decision
  const outputs = block.outputs.map((out) => {
    const raw = evalExpr(out.expr, scope)
    const val =
      goal?.cost === out.id
        ? atBoundary(raw, goal.budget)
        : goal?.result === out.id
          ? atBoundary(raw, goal.target)
          : raw
    scope[out.id] = val
    return { out, val: withoutNoise(val) }
  })
  return { scope, outputs }
}

interface Choice {
  readonly label: string
  readonly cost: number
  readonly result: number
}

const byResult = (a: Choice, b: Choice) =>
  b.result - a.result || a.cost - b.cost
const byCost = (a: Choice, b: Choice) => a.cost - b.cost || b.result - a.result

const rank = (
  block: PlaygroundBlock,
  goal: PlaygroundDecision,
  inputs: Inputs
) => {
  const choices = (block.presets ?? []).map(({ label, values }) => {
    const { scope } = calculate(block, { ...inputs, ...values })
    return {
      label,
      cost: atBoundary(evalExpr(goal.cost, scope), goal.budget),
      result: atBoundary(evalExpr(goal.result, scope), goal.target)
    }
  })
  if (
    choices.some(
      ({ cost, result }) => !Number.isFinite(cost) || !Number.isFinite(result)
    )
  )
    return undefined

  const within = choices.filter((c) => c.cost <= goal.budget).sort(byResult)
  const reaching = choices.filter((c) => c.result >= goal.target).sort(byCost)
  const feasible = reaching.filter((c) => c.cost <= goal.budget)
  const best = feasible[0] ?? within[0]
  const alternative = feasible[1] ?? within.find((c) => c !== best)
  const cheapest = reaching[0]
  return { best, alternative, cheapest }
}

export const decide = (
  block: PlaygroundBlock,
  goal: PlaygroundDecision,
  inputs: Inputs
) => {
  const ranked = rank(block, goal, inputs)
  if (!ranked) return undefined
  const control = block.controls.find((c) => c.id === goal.assumption)
  if (Predicate.isTagged(control, "Select")) {
    for (const { label, value } of control.options) {
      if (value === inputs[control.id]) continue
      const other = rank(block, goal, { ...inputs, [control.id]: value })
      if (other?.best && other.best.label !== ranked.best?.label) {
        return {
          ...ranked,
          reversal: { assumption: control.label, label, best: other.best }
        }
      }
    }
  }
  return { ...ranked, reversal: undefined }
}
