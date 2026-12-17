export const pointScale = (values: ReadonlyArray<number>) => {
  let min = values[0] ?? 0
  let max = min
  for (const value of values) {
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  const divisor = Number.isFinite(max - min) ? 1 : 2
  const span = max / divisor - min / divisor
  const percent = (value: number) =>
    span === 0 ? 50 : ((value / divisor - min / divisor) / span) * 100
  return { min, max, percent }
}
