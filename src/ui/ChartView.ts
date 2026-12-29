import { Effect, Queue, Stream } from "effect"
import { valueToRatio } from "effect-ui-extra/direct"
import * as Mount from "effect/ui/Mount"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { withoutNoise } from "../core/expr.js"
import { sum } from "../core/flow.js"
import { roundTicks } from "../core/axis.js"
import { chartLabelWidth, textWidth } from "../core/textWidth.js"
import { trendAxis, trendSegments, trendTicks } from "../core/trend.js"
import { balance, withEnding } from "../core/waterfall.js"
import { ChartBlockSchema } from "../schema/blocks.js"
import type { ChartBlock } from "../schema/blocks.js"
import {
  difference,
  formatDifference,
  formatMeasurement,
  formatNumber,
  panelHeading,
  seriesColor
} from "./helpers.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const ChartPropsSchema = Schema.Struct({
  block: ChartBlockSchema,
  scenario: Schema.optional(Schema.String),
  embedded: Schema.optional(Schema.Boolean)
})

const ChartModelSchema = Schema.Struct({
  width: Schema.Finite,
  selected: Schema.Finite,
  preview: Schema.Finite
})

const ChartMessage = UiSchema.TaggedEnum({
  Measured: { width: Schema.Finite },
  SelectPoint: { index: Schema.Finite },
  Preview: { index: Schema.Finite }
})

const maxWidth = 620

const MeasurePlot = Mount.makeStream(
  "MeasurePlot",
  { args: {} },
  (node: HTMLElement) =>
    Stream.callback<typeof ChartMessage.Type>((queue) =>
      Effect.gen(function* () {
        const Observer = node.ownerDocument.defaultView?.ResizeObserver
        if (Observer === undefined) return
        const observer = new Observer(([entry]) => {
          if (entry === undefined || entry.contentRect.width <= 0) return
          const width = Math.max(
            160,
            Math.min(maxWidth, Math.floor(entry.contentRect.width))
          )
          Queue.offerUnsafe(queue, ChartMessage.Measured({ width }))
        })
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => observer.disconnect())
        )
        observer.observe(node)
      })
    )
)

const ChartDef = Html.component({
  name: "ChartView",
  props: ChartPropsSchema,
  model: ChartModelSchema,
  message: ChartMessage
})

interface Bounds {
  readonly min: number
  readonly max: number
}

const extent = (
  values: ReadonlyArray<number>,
  includeZero: boolean
): Bounds => {
  const drawn = values.filter(Number.isFinite)
  if (drawn.length === 0) return { min: 0, max: 1 }
  const [first = 0] = includeZero ? [0] : drawn
  let min = first
  let max = first
  for (const v of drawn) {
    if (v < min) min = v
    if (v > max) max = v
  }
  if (min !== max) return { min, max }
  const pad = max === 0 ? 1 : Math.abs(max) * 0.2
  return { min: includeZero && max >= 0 ? 0 : min - pad, max: max + pad }
}

/** Room beyond the values, for a chart without an axis. */
const paddedBounds = (
  values: ReadonlyArray<number>,
  includeZero: boolean
): Bounds => {
  const { min, max } = extent(values, includeZero)
  const pad = (max - min) * 0.08
  return { min: includeZero && min >= 0 ? 0 : min - pad, max: max + pad }
}

const isBars = ({ chartType }: ChartBlock) =>
  chartType === "bar" || chartType === "grouped"

const waterfallSteps = (block: ChartBlock) => {
  const values = block.series[0]?.values ?? []
  return block.categories.map((cat, idx) => {
    const change = isChange(block, idx)
    const value = values[idx] ?? 0
    return {
      cat,
      value,
      change,
      start: change ? balance(values.slice(0, idx)) : 0,
      end: change ? balance(values.slice(0, idx + 1)) : value
    }
  })
}

/** Every height that the marks of a chart reach, with its reference line. */
const heights = (block: ChartBlock): ReadonlyArray<number> => {
  const reference = block.referenceLine ? [block.referenceLine.value] : []
  if (block.chartType === "waterfall")
    return [
      ...waterfallSteps(block).flatMap(({ start, end }) => [start, end]),
      ...reference
    ]
  if (block.chartType === "stacked") {
    const total = (idx: number, side: (a: number, b: number) => number) =>
      block.series.reduce((sum, s) => sum + side(0, s.values[idx] ?? 0), 0)
    return [
      ...block.categories.flatMap((_, idx) => [
        total(idx, Math.max),
        total(idx, Math.min)
      ]),
      ...reference
    ]
  }
  return [
    ...block.series.flatMap((s) => s.values.filter((v) => v !== null)),
    ...reference
  ]
}

const fromZero = ({ chartType }: ChartBlock) =>
  chartType !== "line" && chartType !== "sparkline"

const plotTop = 26

const heightScale =
  ({ min, max }: Bounds, plotH: number) =>
  (v: number) =>
    plotTop + plotH - ((v - min) / (max - min || 1)) * plotH

/** Labelled bars, which need no axis, or undefined when their labels don't fit. */
const labelledBars = (block: ChartBlock, width: number) => {
  const { categories, series, unit } = block
  if (!isBars(block) || categories.length > 8 || series.length > 2)
    return undefined
  const height = 232
  const padL = 8
  const bounds = paddedBounds(heights(block), true)
  const mapY = heightScale(bounds, height - plotTop - 42)
  const slotW = (width - 2 * padL) / Math.max(1, categories.length)
  const { barW, step, groupW } = barWidths(slotW, series.length)
  const labels = categories.flatMap((_, cIdx) =>
    series.flatMap((s, sIdx) => {
      const v = s.values[cIdx]
      if (typeof v !== "number") return []
      const center =
        padL + (cIdx + 0.5) * slotW - groupW / 2 + sIdx * step + barW / 2
      const half = chartLabelWidth(formatMeasurement(v, unit)) / 2 + 1
      return [
        {
          left: center - half,
          right: center + half,
          y: Math.min(mapY(0), mapY(v))
        }
      ]
    })
  )
  const fit = labels.every(
    (a, i) =>
      a.left >= 0 &&
      a.right <= width &&
      labels
        .slice(i + 1)
        .every(
          (b) =>
            a.right <= b.left ||
            b.right <= a.left ||
            Math.abs(a.y - b.y) >= labelHeight
        )
  )
  return fit ? { height, padL, padR: padL, bounds, ticks: [] } : undefined
}

/** The height of one line of text in a chart. */
const labelHeight = 16

const barWidths = (slotW: number, seriesCount: number) => {
  const count = Math.max(1, seriesCount)
  const groupW = Math.min(slotW * 0.76, count * 42)
  const gap = count > 1 ? Math.min(4, groupW / (count * 3)) : 0
  const barW = (groupW - gap * (count - 1)) / count
  return { groupW, barW, step: barW + gap }
}

/** The space beside a plot that its labels may take, and what they have at least. */
const axisRoom = (width: number) => ({
  least: 48,
  most: Math.min(120, width / 4)
})

/** How a chart fills its width. `unitApart` says that the axis has no room for the unit. */
const chartFrame = (block: ChartBlock, width: number) => {
  if (block.chartType === "sparkline")
    return {
      height: 128,
      padL: 24,
      padR: block.series.length === 1 ? 96 : width < 400 ? 12 : 24,
      bounds: paddedBounds(heights(block), false),
      ticks: [],
      unitApart: false
    }
  const labelled = labelledBars(block, width)
  if (labelled) return { ...labelled, unitApart: false }

  const { min, max } = extent(heights(block), fromZero(block))
  const values = roundTicks(min, max)
  const [bottom = min, next = max] = values
  const formatter = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Math.min(
      100,
      Math.max(0, Math.ceil(-Math.log10(next - bottom)) + 1)
    )
  })
  const written = (unit: string | undefined) => {
    const ticks = values.map((value) => ({
      value,
      label: formatNumber(value, unit, formatter)
    }))
    const widest = Math.max(...ticks.map((tick) => chartLabelWidth(tick.label)))
    return { ticks, room: Math.ceil(widest) + 10 }
  }
  const { least, most } = axisRoom(width)
  const withUnit = written(block.unit)
  const unitApart = Boolean(block.unit) && withUnit.room > most
  const { ticks, room } = unitApart ? written(undefined) : withUnit
  return {
    height: 280,
    padL: Math.min(width / 2, Math.max(least, room)),
    padR: width < 400 ? 12 : 24,
    bounds: { min: bottom, max: values.at(-1) ?? max },
    ticks,
    unitApart
  }
}

type Frame = ReturnType<typeof chartFrame>

/** The first way to write the labels above the bars that fits, or none. The axis and the table have the values too. */
const fittingLabels = (
  ways: ReadonlyArray<ReadonlyArray<string>>,
  slotW: number
): ReadonlyArray<string> =>
  ways.find((labels) =>
    labels.every((text) => textWidth(text.replace(/\d/g, "0")) <= slotW)
  ) ?? []

const renderReferenceLineY = (
  h: Html.H<typeof ChartMessage.Type>,
  block: ChartBlock,
  mapY: (v: number) => number,
  plotLeft: number,
  plotRight: number
) => {
  const ref = block.referenceLine
  if (ref === undefined) return false as const
  const y = mapY(ref.value)
  return h.line.attrs({
    x1: String(plotLeft),
    y1: String(y),
    x2: String(plotRight),
    y2: String(y),
    stroke: "var(--ev-fg)",
    "stroke-width": "1.5",
    "stroke-dasharray": "5 4"
  })
}

const referenceLabel = (block: ChartBlock) => {
  const ref = block.referenceLine
  if (ref === undefined) return ""
  const value = formatMeasurement(ref.value, block.unit)
  return ref.label ? `${ref.label}: ${value}` : value
}

/** A waterfall opens and ends with a balance, and every step between them is a change. */
const isChange = ({ chartType, categories }: ChartBlock, index: number) =>
  chartType === "waterfall" && index > 0 && index < categories.length - 1

const reading = (
  block: ChartBlock,
  value: number | null | undefined,
  index: number
) => {
  if (typeof value !== "number") return "No value"
  return isChange(block, index)
    ? formatDifference(value, block.unit)
    : formatMeasurement(value, block.unit)
}

const inspect = (block: ChartBlock, index: number) =>
  `${block.categories[index] ?? String(index + 1)}: ${block.series
    .map((s) => `${s.name} ${reading(block, s.values[index], index)}`)
    .join(" · ")}`

const compareAt = (block: ChartBlock, index: number) => {
  const ref = block.referenceLine
  if (block.chartType !== "hbar" || !ref) return inspect(block, index)
  const differences = block.series.map(({ name, values }) => {
    const v = values[index]
    if (typeof v !== "number") return `${name} No value`
    if (v === ref.value) return `${name} matches`
    const gap = formatDifference(
      difference(v, ref.value),
      block.unit,
      "magnitude"
    )
    const direction = v > ref.value ? "above" : "below"
    return `${name} ${gap} ${direction}`
  })
  return `${block.categories[index]} vs ${formatMeasurement(ref.value, block.unit)}: ${differences.join(" · ")}`
}

export const renderHorizontalBars = <M>(
  h: Html.H<M>,
  block: ChartBlock,
  selected: number,
  selectPoint: (index: number) => M
) => {
  const ref = block.referenceLine
  const values = block.series.flatMap((s) => s.values.filter((v) => v !== null))
  const { min, max } = paddedBounds(ref ? [...values, ref.value] : values, true)
  const percent = (v: number) => valueToRatio(v, min, max) * 100
  const zero = percent(0)
  const marker = ref && `${percent(ref.value)}%`
  const paired = block.series.length === 2
  const single = block.series.length === 1
  return h.div
    .class(
      "ev-bars",
      paired && "ev-paired",
      single && ref !== undefined && "ev-differences"
    )
    .attrs({ role: "group", "aria-label": block.ariaLabel })
    .children(
      (single || paired) &&
        h.div
          .class("ev-bars-head")
          .children(
            ...block.series.map((s) => h.span.children(s.name)),
            single &&
              ref &&
              h.span.children(`vs ${formatMeasurement(ref.value, block.unit)}`)
          ),
      ...block.categories.map((cat, index) =>
        h.button
          .class("ev-bar-row")
          .attrs({
            type: "button",
            "data-category": cat,
            "aria-label": inspect(block, index),
            "aria-pressed": selected === index ? "true" : "false"
          })
          .on("click", selectPoint(index))
          .children(
            h.span.class("ev-category").children(cat),
            ...block.series.flatMap((series, i) => {
              const value = series.values[index]
              const end = typeof value === "number" ? percent(value) : zero
              return [
                !single &&
                  !paired &&
                  h.span.class("ev-series").children(series.name),
                h.svg
                  .attrs({ "aria-hidden": "true", width: "100%", height: "28" })
                  .children(
                    end !== zero &&
                      h.rect.attrs({
                        x: `${Math.min(zero, end)}%`,
                        y: "8",
                        height: "12",
                        width: `${Math.abs(end - zero)}%`,
                        fill: paired
                          ? i === 0
                            ? "var(--ev-fg-muted)"
                            : seriesColor(0)
                          : seriesColor(i)
                      }),
                    marker !== undefined &&
                      h.line.class("ev-target-gap").attrs({
                        x1: marker,
                        x2: marker,
                        y1: "8",
                        y2: "20",
                        stroke: "var(--ev-bg-standalone)",
                        "stroke-width": "5"
                      }),
                    marker !== undefined &&
                      h.line.class("ev-target").attrs({
                        x1: marker,
                        x2: marker,
                        y1: "2",
                        y2: "26",
                        stroke: "var(--ev-fg)",
                        "stroke-width": "2"
                      })
                  ),
                h.span
                  .class("ev-measure ev-mono")
                  .children(reading(block, value, index)),
                single &&
                  ref &&
                  h.span
                    .class("ev-measure ev-mono")
                    .children(
                      typeof value !== "number"
                        ? "—"
                        : formatDifference(
                            difference(value, ref.value),
                            block.unit,
                            "compact"
                          )
                    )
              ]
            })
          )
      )
    )
}

const zeroMark = (
  h: Html.H<typeof ChartMessage.Type>,
  x: number,
  width: number,
  y: number,
  stroke: string
) =>
  h.line.attrs({
    "data-zero": "true",
    x1: String(x),
    x2: String(x + width),
    y1: String(y),
    y2: String(y),
    stroke,
    "stroke-width": "2"
  })

const renderChartSvg = (
  h: Html.H<typeof ChartMessage.Type>,
  block: ChartBlock,
  width: number,
  { height, padL, padR, bounds, ticks }: Frame,
  activeIndex: number
) => {
  const categories = block.categories
  const series = block.series
  const catCount = Math.max(1, categories.length)

  const sparkline = block.chartType === "sparkline"
  const padB = sparkline ? 26 : 42
  const plotW = width - padL - padR
  const plotH = height - plotTop - padB
  const slotW = plotW / catCount
  const mapY = heightScale(bounds, plotH)
  const gridlines = ticks.map(({ value, label }) => {
    const y = mapY(value)
    return h.g.attr("data-tick", String(value)).children(
      h.line.attrs({
        x1: String(padL),
        y1: String(y),
        x2: String(width - padR),
        y2: String(y),
        stroke: "var(--ev-hairline)",
        "stroke-width": "1"
      }),
      h.svgText
        .attrs({
          x: String(padL - 8),
          y: String(y + 4),
          "text-anchor": "end",
          "font-size": "12",
          fill: "var(--ev-fg-muted)"
        })
        .children(label)
    )
  })
  const svg = h.svg.attrs({
    width: String(width),
    height: String(height),
    viewBox: `0 0 ${String(width)} ${String(height)}`,
    role: "img",
    "aria-label": block.ariaLabel
  })

  if (block.chartType === "waterfall") {
    const steps = waterfallSteps(block)
    // On a phone, the axis alone carries a unit that the bars have no room for.
    const valueLabels = fittingLabels(
      [block.unit, undefined].map((unit) =>
        steps.map(({ value, change }) =>
          change
            ? formatDifference(value, unit, "compact")
            : formatMeasurement(value, unit)
        )
      ),
      slotW
    )

    return svg.children(
      ...gridlines,
      bounds.min < 0 &&
        h.line.attrs({
          "data-baseline": "true",
          x1: String(padL),
          y1: String(mapY(0)),
          x2: String(width - padR),
          y2: String(mapY(0)),
          stroke: "var(--ev-border-strong)"
        }),
      renderReferenceLineY(h, block, mapY, padL, width - padR),
      ...steps.map((step, idx) => {
        const barW = Math.min(54, slotW * 0.62)
        const cx = padL + idx * slotW + slotW / 2
        const y1 = mapY(step.start)
        const y2 = mapY(step.end)
        const topY = Math.min(y1, y2)
        const barH = Math.abs(y2 - y1)
        const isActive = activeIndex === idx
        const fill = seriesColor(!step.change ? 0 : step.value >= 0 ? 1 : 2)
        const prevStep = idx > 0 ? steps[idx - 1] : undefined
        const prevRightX =
          prevStep !== undefined
            ? padL + (idx - 1) * slotW + slotW / 2 + barW / 2
            : undefined
        const linkY = mapY(prevStep?.end ?? 0)

        return h.g
          .attrs({ "data-category": step.cat, style: "cursor: pointer" })
          .on("pointerenter", ChartMessage.Preview({ index: idx }))
          .on("click", ChartMessage.SelectPoint({ index: idx }))
          .children(
            prevRightX !== undefined &&
              h.line.attrs({
                x1: String(prevRightX),
                y1: String(linkY),
                x2: String(cx - barW / 2),
                y2: String(linkY),
                stroke: "var(--ev-border-strong)",
                "stroke-width": "1",
                "stroke-dasharray": "3 3"
              }),
            step.value === 0
              ? zeroMark(h, cx - barW / 2, barW, topY, "var(--ev-fg)")
              : h.rect.attrs({
                  x: String(cx - barW / 2),
                  y: String(topY),
                  width: String(barW),
                  height: String(barH),
                  fill,
                  stroke: isActive ? "var(--ev-fg)" : "none",
                  "stroke-width": isActive ? "2" : "0"
                }),
            categories.length <= 11 &&
              valueLabels.length > 0 &&
              h.svgText
                .attrs({
                  x: String(cx),
                  y: String(topY - 6),
                  "text-anchor": "middle",
                  "font-size": "12",
                  "font-weight": "500",
                  fill: "var(--ev-fg)"
                })
                .children(valueLabels[idx]),
            h.svgText
              .attrs({
                x: String(cx),
                y: String(height - 14),
                "text-anchor": "middle",
                "font-size": "12",
                fill: "var(--ev-fg-muted)"
              })
              .children(step.cat)
          )
      })
    )
  }

  if (block.chartType === "stacked") {
    const barW = Math.min(56, slotW * 0.6)
    const totals = categories.map((_, idx) => {
      const values = series.map((s) => s.values[idx])
      return values.every((v) => typeof v === "number")
        ? withoutNoise(sum(values))
        : Number.NaN
    })
    // A third of 100 has no end, so an exact total can be wider than its slot.
    const totalLabels = fittingLabels(
      [block.unit, undefined].flatMap((unit) => [
        totals.map((v) => formatMeasurement(v, unit)),
        totals.map((v) => formatNumber(v, unit))
      ]),
      slotW
    )

    return svg.children(
      ...gridlines,
      renderReferenceLineY(h, block, mapY, padL, width - padR),
      ...categories.map((cat, cIdx) => {
        const cx = padL + cIdx * slotW + slotW / 2
        const isActive = activeIndex === cIdx
        let posAcc = 0
        let negAcc = 0
        const rects = series.map((s, sIdx) => {
          const v = s.values[cIdx]
          if (typeof v !== "number") return false as const
          const base = v >= 0 ? posAcc : negAcc
          const next = base + v
          if (v >= 0) posAcc = next
          else negAcc = next
          const yTop = mapY(Math.max(base, next))
          const yBot = mapY(Math.min(base, next))
          if (v === 0)
            return zeroMark(
              h,
              cx - barW / 2,
              barW,
              yTop,
              isActive ? "var(--ev-fg)" : seriesColor(sIdx)
            )
          return h.rect.attrs({
            x: String(cx - barW / 2),
            y: String(yTop),
            width: String(barW),
            height: String(yBot - yTop),
            fill: seriesColor(sIdx),
            stroke: isActive ? "var(--ev-fg)" : "var(--ev-code-bg)",
            "stroke-width": isActive ? "1.5" : "0.75"
          })
        })
        return h.g
          .attrs({ "data-category": cat, style: "cursor: pointer" })
          .on("pointerenter", ChartMessage.Preview({ index: cIdx }))
          .on("click", ChartMessage.SelectPoint({ index: cIdx }))
          .children(
            ...rects,
            categories.length <= 10 &&
              totalLabels.length > 0 &&
              h.svgText
                .attrs({
                  x: String(cx),
                  y: String(mapY(posAcc) - 6),
                  "text-anchor": "middle",
                  "font-size": "12",
                  "font-weight": "500",
                  fill: "var(--ev-fg)"
                })
                .children(totalLabels[cIdx]),
            h.svgText
              .attrs({
                x: String(cx),
                y: String(height - 14),
                "text-anchor": "middle",
                "font-size": "12",
                fill: "var(--ev-fg-muted)"
              })
              .children(cat)
          )
      })
    )
  }

  const zeroY = mapY(0)

  if (block.chartType === "line" || block.chartType === "area" || sparkline) {
    const axis = trendAxis(block, padL, plotW)
    const baselineY = sparkline ? plotTop + plotH : zeroY

    return svg.children(
      ...gridlines,
      renderReferenceLineY(h, block, mapY, padL, width - padR),
      ...series.flatMap((s, sIdx) => {
        const color = seriesColor(sIdx)
        return trendSegments(axis, s, mapY).map((points) => {
          const first = points[0]
          const last = points.at(-1)
          if (!first || !last) return false as const
          const line = points
            .map(({ x, y }, i) => `${i === 0 ? "M" : "L"} ${x} ${y}`)
            .join(" ")
          return h.g.children(
            points.length > 1 &&
              block.chartType !== "line" &&
              h.path.attrs({
                d: `${line} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`,
                fill: color,
                "fill-opacity": "0.2"
              }),
            points.length > 1 &&
              h.path.attrs({
                d: line,
                fill: "none",
                stroke: color,
                "stroke-width": "2.25",
                "stroke-linecap": "round",
                "stroke-linejoin": "round"
              }),
            ...points.map(({ x, y, label, index }) => {
              const isActive = activeIndex === index
              return h.circle
                .attrs({
                  cx: String(x),
                  cy: String(y),
                  r: isActive ? "6.5" : sparkline ? "3.5" : "4.5",
                  fill: isActive ? "var(--ev-fg)" : color,
                  stroke: "var(--ev-code-bg)",
                  "stroke-width": "1.5",
                  "data-category": label,
                  "data-index": String(index),
                  "data-series": String(sIdx),
                  style: "cursor: pointer"
                })
                .on("pointerenter", ChartMessage.Preview({ index }))
                .on("click", ChartMessage.SelectPoint({ index }))
            }),
            sparkline &&
              series.length === 1 &&
              last.index === categories.length - 1 &&
              h.svgText
                .attrs({
                  x: String(last.x + 10),
                  y: String(last.y + 4),
                  "text-anchor": "start",
                  "font-size": "13",
                  "font-weight": "600",
                  fill: "var(--ev-fg)"
                })
                .children(formatMeasurement(last.value, block.unit))
          )
        })
      }),
      ...(sparkline ? [] : trendTicks(axis, width)).map(
        ({ x, label, index, anchor }) =>
          h.svgText
            .attrs({
              x: String(x),
              y: String(height - 14),
              "data-index": String(index),
              "text-anchor": anchor,
              "font-size": "12",
              fill: "var(--ev-fg-muted)"
            })
            .children(label)
      )
    )
  }

  const { groupW, barW, step } = barWidths(slotW, series.length)
  const labelled = ticks.length === 0

  return svg.children(
    ...gridlines,
    labelled &&
      h.line.attrs({
        x1: String(padL),
        y1: String(zeroY),
        x2: String(width - padR),
        y2: String(zeroY),
        stroke: "var(--ev-border-strong)"
      }),
    renderReferenceLineY(h, block, mapY, padL, width - padR),
    ...categories.map((cat, cIdx) => {
      const cx = padL + cIdx * slotW + slotW / 2
      const groupStart = cx - groupW / 2
      const isActive = activeIndex === cIdx
      return h.g
        .attrs({ "data-category": cat, style: "cursor: pointer" })
        .on("pointerenter", ChartMessage.Preview({ index: cIdx }))
        .on("click", ChartMessage.SelectPoint({ index: cIdx }))
        .children(
          ...series.map((s, sIdx) => {
            const v = s.values[cIdx]
            if (typeof v !== "number") return false as const
            const yVal = mapY(v)
            const topY = Math.min(zeroY, yVal)
            const barH = Math.abs(yVal - zeroY)
            const bx = groupStart + sIdx * step
            return h.g.children(
              v === 0
                ? zeroMark(
                    h,
                    bx,
                    barW,
                    topY,
                    isActive ? "var(--ev-fg)" : seriesColor(sIdx)
                  )
                : h.rect.attrs({
                    x: String(bx),
                    y: String(topY),
                    width: String(barW),
                    height: String(barH),
                    fill: seriesColor(sIdx),
                    stroke: isActive ? "var(--ev-fg)" : "none",
                    "stroke-width": isActive ? "2" : "0"
                  }),
              labelled &&
                h.svgText
                  .attrs({
                    x: String(bx + barW / 2),
                    y: String(topY - 6),
                    "text-anchor": "middle",
                    "font-size": "12",
                    "font-weight": "500",
                    fill: "var(--ev-fg)"
                  })
                  .children(formatMeasurement(v, block.unit))
            )
          }),
          h.svgText
            .attrs({
              x: String(cx),
              y: String(height - 14),
              "text-anchor": "middle",
              "font-size": "12",
              fill: "var(--ev-fg-muted)"
            })
            .children(cat)
        )
    })
  )
}

export const ChartView = ChartDef.make({
  init: () => ({
    width: maxWidth,
    selected: -1,
    preview: -1
  }),
  update: {
    Measured: ($, { width }) =>
      $.model.width === width ? $.model : $.evolve({ width }),
    SelectPoint: ($, { index }) => $.evolve({ selected: index, preview: -1 }),
    Preview: ($, { index }) =>
      $.model.selected >= 0 ? $.model : $.evolve({ preview: index })
  },
  view: (h, model) => {
    const block = withEnding(h.props.block)
    const horizontal = block.chartType === "hbar"
    const frame = horizontal ? undefined : chartFrame(block, model.width)
    const activeIndex = model.selected < 0 ? model.preview : model.selected
    const readoutText =
      activeIndex >= 0
        ? compareAt(block, activeIndex)
        : horizontal && block.referenceLine && block.categories.length > 0
          ? `Select a row to compare with ${formatMeasurement(block.referenceLine.value, block.unit)}.`
          : ""

    const showLegend =
      (block.series.length > 1 && block.chartType !== "hbar") ||
      block.chartType === "waterfall"

    const plot = h.div.class("ev-chart-box")
    const chartBody = [
      (horizontal ? plot : plot.onMount(MeasurePlot({})))
        .on("pointerleave", ChartMessage.Preview({ index: -1 }))
        .children(
          (showLegend ||
            block.referenceLine !== undefined ||
            frame?.unitApart) &&
            h.div
              .class("ev-chart-legend")
              .children(
                ...(block.chartType === "waterfall"
                  ? [
                      h.span
                        .class("ev-legend-item")
                        .children(
                          h.span
                            .class("ev-legend-swatch")
                            .attr("style", `background: ${seriesColor(0)}`),
                          "Start and end"
                        ),
                      h.span
                        .class("ev-legend-item")
                        .children(
                          h.span
                            .class("ev-legend-swatch")
                            .attr("style", `background: ${seriesColor(1)}`),
                          "Increase"
                        ),
                      h.span
                        .class("ev-legend-item")
                        .children(
                          h.span
                            .class("ev-legend-swatch")
                            .attr("style", `background: ${seriesColor(2)}`),
                          "Decrease"
                        )
                    ]
                  : showLegend
                    ? block.series.map((s, idx) =>
                        h.span
                          .class("ev-legend-item")
                          .children(
                            h.span
                              .class("ev-legend-swatch")
                              .attr("style", `background: ${seriesColor(idx)}`),
                            s.name
                          )
                      )
                    : []),
                block.referenceLine !== undefined &&
                  h.span
                    .class("ev-legend-item")
                    .children(
                      h.span.class(
                        "ev-legend-rule",
                        horizontal && "ev-rule-vertical"
                      ),
                      referenceLabel(block)
                    ),
                (block.chartType === "waterfall" ||
                  (horizontal &&
                    block.series.length === 1 &&
                    block.referenceLine !== undefined)) &&
                  block.unit === "%" &&
                  h.span("pp = percentage points"),
                frame?.unitApart &&
                  h.span
                    .class("ev-legend-item")
                    .children(`Unit: ${block.unit ?? ""}`)
              ),
          frame === undefined
            ? renderHorizontalBars(h, block, model.selected, (index) =>
                ChartMessage.SelectPoint({
                  index: index === model.selected ? -1 : index
                })
              )
            : renderChartSvg(h, block, model.width, frame, activeIndex),
          h.div.class("ev-chart-readout").children(
            !horizontal &&
              block.categories.length > 0 &&
              h.select
                .class("ev-select")
                .attr("aria-label", `Inspect: ${block.ariaLabel}`)
                .value(String(model.selected))
                .on("change", ({ value }) =>
                  ChartMessage.SelectPoint({ index: Number(value) })
                )
                .children(
                  h.option.attr("value", "-1").children("Inspect"),
                  ...block.categories.map((cat, idx) =>
                    h.option.attr("value", String(idx)).children(cat)
                  )
                ),
            h.output.attr("aria-live", "polite").children(readoutText)
          )
        ),
      block.source !== undefined &&
        h.div.class("ev-chart-source").children(`Source: ${block.source}`),
      h.details.class("ev-fold").children(
        h.summary("Data table"),
        h.div.class("ev-table-wrap").children(
          h.table.class("ev-table").children(
            h.caption(block.ariaLabel),
            h.thead.children(
              h.tr.children(
                h.th
                  .attr("scope", "col")
                  .children(block.xScale === "time" ? "Date" : "Category"),
                ...block.series.map((s) =>
                  h.th.attr("scope", "col").class("ev-num").children(s.name)
                )
              )
            ),
            h.tbody.children(
              ...block.categories.map((cat, idx) =>
                h.tr.children(
                  h.th.attr("scope", "row").children(cat),
                  ...block.series.map((s) =>
                    h.td
                      .class("ev-num")
                      .attr("data-value", String(s.values[idx] ?? ""))
                      .children(reading(block, s.values[idx], idx))
                  )
                )
              )
            )
          )
        )
      ),
      (h.props.scenario !== undefined || model.selected >= 0) &&
        ScenarioCopy(h, {
          key: "copy",
          props: {
            text: [
              h.props.scenario ?? block.title,
              ...(model.selected >= 0 ? [inspect(block, model.selected)] : []),
              ...(model.selected >= 0 && horizontal && block.referenceLine
                ? [readoutText]
                : [])
            ].join("\n")
          }
        })
    ] as const

    if (h.props.embedded === true) {
      return h.div.children(...chartBody)
    }

    return h.section
      .class("ev-panel")
      .children(panelHeading(h, block), ...chartBody)
  }
})
