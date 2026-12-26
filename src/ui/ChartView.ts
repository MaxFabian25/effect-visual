import { Effect, Queue, Stream } from "effect"
import { valueToRatio } from "effect-ui-extra/direct"
import * as Mount from "effect/ui/Mount"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { withoutNoise } from "../core/expr.js"
import { sum } from "../core/flow.js"
import { textWidth } from "../core/textWidth.js"
import { trendAxis, trendSegments, trendTicks } from "../core/trend.js"
import { ChartBlockSchema } from "../schema/blocks.js"
import type { ChartBlock } from "../schema/blocks.js"
import {
  difference,
  formatDifference,
  formatMeasurement,
  formatNumber
} from "./helpers.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const CHART_COLORS: ReadonlyArray<string> = [
  "var(--ev-chart-1)",
  "var(--ev-chart-2)",
  "var(--ev-chart-3)",
  "var(--ev-chart-4)",
  "var(--ev-chart-5)",
  "var(--ev-chart-6)"
]

const seriesColor = (index: number): string =>
  CHART_COLORS[index % CHART_COLORS.length] ?? "var(--ev-chart-1)"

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

const niceBounds = (
  values: ReadonlyArray<number>,
  includeZero: boolean
): { readonly min: number; readonly max: number } => {
  if (values.length === 0) return { min: 0, max: 1 }
  let min = includeZero ? 0 : (values[0] ?? 0)
  let max = includeZero ? 0 : (values[0] ?? 0)
  for (const v of values) {
    if (v < min) min = v
    if (v > max) max = v
  }
  if (min === max) {
    const pad = max === 0 ? 1 : Math.abs(max) * 0.2
    return { min: includeZero && max >= 0 ? 0 : min - pad, max: max + pad }
  }
  const span = max - min
  const pad = span * 0.08
  return {
    min: includeZero && min >= 0 ? 0 : min - pad,
    max: max + pad
  }
}

const buildTicks = (min: number, max: number, unit?: string) => {
  const step = (max - min) / 4
  const formatter =
    step > 0 && step < 0.1
      ? new Intl.NumberFormat("en-US", {
          maximumFractionDigits: Math.min(100, Math.ceil(-Math.log10(step)) + 1)
        })
      : undefined
  return Array.from({ length: 5 }, (_, i) => {
    const value = min + step * i
    return { value, label: formatNumber(value, unit, formatter) }
  })
}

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

const reading = (
  block: ChartBlock,
  value: number | null | undefined,
  index: number
) => {
  if (typeof value !== "number") return "No value"
  return block.chartType === "waterfall" && index > 0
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
  const { min, max } = niceBounds(ref ? [...values, ref.value] : values, true)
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
  activeIndex: number
) => {
  const categories = block.categories
  const series = block.series
  const catCount = Math.max(1, categories.length)
  const refValues =
    block.referenceLine !== undefined ? [block.referenceLine.value] : []

  const sparkline = block.chartType === "sparkline"
  const bars = block.chartType === "bar" || block.chartType === "grouped"
  const labelledBars = bars && catCount <= 8 && series.length <= 2
  const height = sparkline ? 128 : labelledBars ? 232 : 280
  const padL = sparkline
    ? 24
    : labelledBars
      ? 8
      : width < 400 && !block.unit
        ? 48
        : 68
  const padR =
    sparkline && series.length === 1
      ? 96
      : labelledBars
        ? 8
        : width < 400
          ? 12
          : 24
  const padT = 26
  const padB = sparkline ? 26 : 42
  const plotW = width - padL - padR
  const plotH = height - padT - padB
  const slotW = plotW / catCount

  if (block.chartType === "waterfall") {
    const primary = series[0]
    const vals = primary?.values ?? []
    const steps: Array<{
      readonly cat: string
      readonly start: number
      readonly end: number
      readonly delta: number
      readonly isFirst: boolean
    }> = []
    let running = 0
    categories.slice(0, vals.length).forEach((cat, idx) => {
      const delta = vals[idx]
      if (typeof delta !== "number") return
      const start = idx === 0 ? 0 : running
      const end = idx === 0 ? delta : running + delta
      running = end
      steps.push({ cat, start, end, delta, isFirst: idx === 0 })
    })
    const allVals = [...steps.flatMap((s) => [s.start, s.end]), ...refValues]
    const { min, max } = niceBounds(allVals, true)
    const mapY = (v: number): number =>
      padT + plotH - ((v - min) / (max - min || 1)) * plotH
    const ticks = buildTicks(min, max, block.unit)

    return h.svg
      .attrs({
        width: String(width),
        height: String(height),
        viewBox: `0 0 ${String(width)} ${String(height)}`,
        role: "img",
        "aria-label": block.ariaLabel
      })
      .children(
        ...ticks.map(({ value, label }) => {
          const y = mapY(value)
          return h.g.children(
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
          const fill = step.isFirst
            ? seriesColor(0)
            : step.delta >= 0
              ? seriesColor(1)
              : seriesColor(2)
          const prevStep = idx > 0 ? steps[idx - 1] : undefined
          const prevRightX =
            prevStep !== undefined
              ? padL + (idx - 1) * slotW + slotW / 2 + barW / 2
              : undefined

          return h.g
            .attrs({ "data-category": step.cat, style: "cursor: pointer" })
            .on("pointerenter", ChartMessage.Preview({ index: idx }))
            .on("click", ChartMessage.SelectPoint({ index: idx }))
            .children(
              prevRightX !== undefined &&
                h.line.attrs({
                  x1: String(prevRightX),
                  y1: String(y1),
                  x2: String(cx - barW / 2),
                  y2: String(y1),
                  stroke: "var(--ev-border-strong)",
                  "stroke-width": "1",
                  "stroke-dasharray": "3 3"
                }),
              step.delta === 0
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
              categories.length <= 10 &&
                h.svgText
                  .attrs({
                    x: String(cx),
                    y: String(topY - 6),
                    "text-anchor": "middle",
                    "font-size": "12",
                    "font-weight": "500",
                    fill: "var(--ev-fg)"
                  })
                  .children(
                    step.isFirst
                      ? formatMeasurement(step.delta, block.unit)
                      : formatDifference(step.delta, block.unit, "compact")
                  ),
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
    const posTotals = categories.map((_, idx) =>
      series.reduce((sum, s) => sum + Math.max(0, s.values[idx] ?? 0), 0)
    )
    const negTotals = categories.map((_, idx) =>
      series.reduce((sum, s) => sum + Math.min(0, s.values[idx] ?? 0), 0)
    )
    const { min, max } = niceBounds(
      [...posTotals, ...negTotals, ...refValues],
      true
    )
    const mapY = (v: number): number =>
      padT + plotH - ((v - min) / (max - min || 1)) * plotH
    const ticks = buildTicks(min, max, block.unit)
    const barW = Math.min(56, slotW * 0.6)
    const totals = categories.map((_, idx) => {
      const values = series.map((s) => s.values[idx])
      return values.every((v) => typeof v === "number")
        ? withoutNoise(sum(values))
        : Number.NaN
    })
    const exactTotals = totals.map((v) => formatMeasurement(v, block.unit))
    // A third of 100 has no end, so an exact total can be wider than its slot.
    const totalLabels = exactTotals.every(
      (text) => textWidth(text.replace(/\d/g, "0")) <= slotW
    )
      ? exactTotals
      : totals.map((v) => formatNumber(v, block.unit))

    return h.svg
      .attrs({
        width: String(width),
        height: String(height),
        viewBox: `0 0 ${String(width)} ${String(height)}`,
        role: "img",
        "aria-label": block.ariaLabel
      })
      .children(
        ...ticks.map(({ value, label }) => {
          const y = mapY(value)
          return h.g.children(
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
        }),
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

  const allSeriesVals = series.flatMap((s) =>
    s.values.filter((v) => v !== null)
  )
  const includeZero =
    block.chartType === "bar" ||
    block.chartType === "grouped" ||
    block.chartType === "area"
  const { min, max } = niceBounds([...allSeriesVals, ...refValues], includeZero)
  const mapY = (v: number): number =>
    padT + plotH - ((v - min) / (max - min || 1)) * plotH
  const zeroY = mapY(0)
  const ticks =
    labelledBars || sparkline ? [] : buildTicks(min, max, block.unit)

  if (block.chartType === "line" || block.chartType === "area" || sparkline) {
    const axis = trendAxis(block, padL, plotW)
    const baselineY = sparkline ? padT + plotH : zeroY

    return h.svg
      .attrs({
        width: String(width),
        height: String(height),
        viewBox: `0 0 ${String(width)} ${String(height)}`,
        role: "img",
        "aria-label": block.ariaLabel
      })
      .children(
        ...ticks.map(({ value, label }) => {
          const y = mapY(value)
          return h.g.children(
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
        }),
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

  const seriesCount = Math.max(1, series.length)
  const groupW = Math.min(slotW * 0.76, seriesCount * 42)
  const barGap = seriesCount > 1 ? Math.min(4, groupW / (seriesCount * 3)) : 0
  const barW = (groupW - barGap * (seriesCount - 1)) / seriesCount

  return h.svg
    .attrs({
      width: String(width),
      height: String(height),
      viewBox: `0 0 ${String(width)} ${String(height)}`,
      role: "img",
      "aria-label": block.ariaLabel
    })
    .children(
      ...ticks.map(({ value, label }) => {
        const y = mapY(value)
        return h.g.children(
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
      }),
      labelledBars &&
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
              const bx = groupStart + sIdx * (barW + barGap)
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
                labelledBars &&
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
    const { block } = h.props
    const horizontal = block.chartType === "hbar"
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
          (showLegend || block.referenceLine !== undefined) &&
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
                          "Start"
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
                  h.span("pp = percentage points")
              ),
          horizontal
            ? renderHorizontalBars(h, block, model.selected, (index) =>
                ChartMessage.SelectPoint({
                  index: index === model.selected ? -1 : index
                })
              )
            : renderChartSvg(h, block, model.width, activeIndex),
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
      .children(
        h.div
          .class("ev-panel-head")
          .children(
            h.div.children(
              h.h2.class("ev-title").children(block.title),
              block.subtitle !== undefined &&
                h.p.class("ev-sub").children(block.subtitle)
            )
          ),
        ...chartBody
      )
  }
})
