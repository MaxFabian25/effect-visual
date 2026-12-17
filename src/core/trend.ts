import { DateTime } from "effect"
import type { ChartBlock, ChartSeries } from "../schema/blocks.js"

export const trendAxis = (
  { categories, xScale }: ChartBlock,
  left: number,
  width: number
) => {
  const positions = categories.map((label, index) =>
    xScale === "time"
      ? DateTime.toEpochMillis(DateTime.makeUnsafe(label))
      : index
  )
  const start = positions[0] ?? 0
  const span = (positions.at(-1) ?? start) - start
  return categories.map((label, index) => ({
    label,
    index,
    x:
      left +
      width * (span === 0 ? 0.5 : ((positions[index] ?? start) - start) / span)
  }))
}

type Axis = ReturnType<typeof trendAxis>

export const trendTicks = (axis: Axis, width: number) => {
  const candidates = axis.map((point) => {
    const size = point.label.length * 8
    const clippedRight = point.x + size / 2 > width
    const clippedLeft = point.x < size / 2
    const anchor = clippedRight ? "end" : clippedLeft ? "start" : "middle"
    const left = point.x - (clippedRight ? size : clippedLeft ? 0 : size / 2)
    return { ...point, anchor, left, right: left + size }
  })
  const last = candidates.at(-1)
  let end = -8
  return candidates.filter((tick) => {
    if (tick.left < end + 8 || tick.right > width) return false
    if (last && tick !== last && tick.index !== 0 && tick.right + 8 > last.left)
      return false
    end = tick.right
    return true
  })
}

type Point = Axis[number] & { readonly y: number; readonly value: number }

export const trendSegments = (
  axis: Axis,
  { values }: ChartSeries,
  mapY: (value: number) => number
) => {
  const segments: Array<Array<Point>> = []
  let segment: Array<Point> = []
  for (const tick of axis) {
    const value = values[tick.index]
    if (typeof value !== "number") {
      segment = []
      continue
    }
    if (segment.length === 0) segments.push(segment)
    segment.push({ ...tick, y: mapY(value), value })
  }
  return segments
}
