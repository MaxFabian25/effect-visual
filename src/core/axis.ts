import { withoutNoise } from "./expr.js"

/** An axis with more steps than this gets crowded. */
const MOST_STEPS = 5

/** The steps that people count in. The last two are for a range that starts and ends between two steps. */
const ROUND = [1, 2, 2.5, 5, 10, 20]

/** Round values from at or below `min` to at or above `max`, such as 0, 50, 100 and 150 for 0 to 145. */
export const roundTicks = (min: number, max: number): ReadonlyArray<number> => {
  const smallest = (max - min) / MOST_STEPS
  const power = 10 ** Math.floor(Math.log10(smallest))
  const range = (step: number) => {
    const first = Math.floor(withoutNoise(min / step))
    const last = Math.ceil(withoutNoise(max / step))
    return { step, first, count: last - first }
  }
  const ranges = ROUND.map((round) => range(withoutNoise(round * power)))
  const { step, first, count } =
    ranges.find((candidate) => candidate.count <= MOST_STEPS) ??
    range(max - min)
  return Array.from({ length: count + 1 }, (_, i) =>
    withoutNoise((first + i) * step)
  )
}
