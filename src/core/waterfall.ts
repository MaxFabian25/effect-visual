import { Formatter } from "effect"
import type { ChartBlock, ChartEnding } from "../schema/blocks.js"
import { withoutNoise } from "./expr.js"
import { sum } from "./flow.js"

const DEFAULT_LABEL = "End"

/** A last value this close to the balance before it is that balance, perhaps rounded. A real change rarely is. */
const SAME_BALANCE = 0.02

type Values = ReadonlyArray<number | null>

/** What an opening balance and its changes add up to, or NaN when one of them has no value. */
export const balance = (values: Values) => {
  const numbers = values.map((value) => value ?? Number.NaN)
  if (!numbers.every(Number.isFinite)) return Number.NaN
  const total = sum(numbers)
  return withoutNoise(total, Math.max(...[total, ...numbers].map(Math.abs)))
}

const sameName = (a: string | undefined, b: string) =>
  a?.trim().toLowerCase() === b.trim().toLowerCase()

/** Says why the values and the ending disagree, or why the ending would count twice. */
export const endingIssue = (
  categories: ReadonlyArray<string>,
  values: Values,
  ending: ChartEnding | undefined
): string | undefined => {
  const total = balance(values)
  const last = values.at(-1)
  if (typeof last !== "number" || !Number.isFinite(total)) return undefined
  const before = balance(values.slice(0, -1))
  if (ending !== undefined && balance([total, -ending.value]) !== 0) {
    const remedy =
      balance([before, -ending.value]) === 0
        ? "Leave out the last value, because the chart draws the ending itself."
        : `Correct a value, or add a step for the difference of ${String(balance([ending.value, -total]))}.`
    return `The values add up to ${String(total)}, and the ending says ${String(ending.value)}. ${remedy}`
  }
  const label = ending?.label ?? DEFAULT_LABEL
  const name = categories[values.length - 1] ?? ""
  if (
    ending === undefined &&
    (sameName(name, label) ||
      (last !== 0 &&
        Math.abs(last - before) <= Math.abs(before) * SAME_BALANCE))
  ) {
    const asBalance = Formatter.formatJson({ label: name, value: last })
    const asChange = Formatter.formatJson({
      ...(sameName(name, label) && { label: "Closing balance" }),
      value: total
    })
    return `A waterfall adds up its values and draws the ending itself, and its last value, ${String(last)} for "${name}", looks like the ending. If it is, take it out of categories and values and add "ending": ${asBalance}. If it is one more change, keep it and add "ending": ${asChange}.`
  }
  return categories.some((category) => sameName(category, label))
    ? `The chart calls its ending "${label}", and a step has the same name. Give "ending" another label.`
    : undefined
}

/** The chart with its ending as the last step, which a waterfall draws from zero. */
export const withEnding = (block: ChartBlock): ChartBlock => {
  const [series] = block.series
  if (block.chartType !== "waterfall" || !series?.values.length) return block
  return {
    ...block,
    categories: [...block.categories, block.ending?.label ?? DEFAULT_LABEL],
    series: [{ ...series, values: [...series.values, balance(series.values)] }]
  }
}
