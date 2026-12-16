import { Effect, Queue, Stream } from "effect"
import { valueToRatio } from "effect-ui-extra/direct"
import * as Mount from "effect/ui/Mount"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { ChartBlockSchema } from "../schema/blocks.js"
import type { ChartBlock } from "../schema/blocks.js"
import { formatNumber, formatSignedDelta } from "./helpers.js"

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

const buildTicks = (
  min: number,
  max: number,
  count: number
): ReadonlyArray<number> => {
  const ticks: Array<number> = []
  const step = (max - min) / Math.max(1, count - 1)
  for (let i = 0; i < count; i++) {
    ticks.push(min + step * i)
  }
  return ticks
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
  const value = formatNumber(ref.value, block.unit)
  return ref.label ? `${ref.label}: ${value}` : value
}

const reading = (value: number | undefined, unit?: string) =>
  value === undefined ? "No value" : formatNumber(value, unit)

const inspect = (block: ChartBlock, index: number) =>
  `${block.categories[index] ?? String(index + 1)}: ${block.series
    .map((s) => `${s.name} ${reading(s.values[index], block.unit)}`)
    .join(" · ")}`

const compareAt = (block: ChartBlock, index: number) => {
  const ref = block.referenceLine
  if (block.chartType !== "hbar" || !ref) return inspect(block, index)
  const differences = block.series.map(({ name, values }) => {
    const v = values[index]
    if (v === undefined) return `${name} No value`
    if (v === ref.value) return `${name} matches`
    const difference = formatNumber(Math.abs(v - ref.value), block.unit)
    const direction = v > ref.value ? "above" : "below"
    return difference === formatNumber(0, block.unit)
      ? `${name} ${direction}`
      : `${name} ${difference} ${direction}`
  })
  return `${block.categories[index]} vs ${formatNumber(ref.value, block.unit)}: ${differences.join(" · ")}`
}

const renderHorizontalBars = (
  h: Html.H<typeof ChartMessage.Type>,
  block: ChartBlock,
  selected: number
) => {
  const ref = block.referenceLine
  const values = block.series.flatMap((s) => s.values)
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
              h.span.children(`vs ${formatNumber(ref.value, block.unit)}`)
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
          .on(
            "click",
            ChartMessage.SelectPoint({ index: index === selected ? -1 : index })
          )
          .children(
            h.span.class("ev-category").children(cat),
            ...block.series.flatMap((series, i) => {
              const value = series.values[index]
              const end = value === undefined ? zero : percent(value)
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
                  .children(reading(value, block.unit)),
                single &&
                  ref &&
                  h.span
                    .class("ev-measure ev-mono")
                    .children(
                      value === undefined
                        ? "—"
                        : formatSignedDelta(value - ref.value, block.unit)
                    )
              ]
            })
          )
      )
    )
}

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

  if (block.chartType === "sparkline") {
    const height = 128
    const padL = 24
    const padR = 96
    const padT = 22
    const padB = 26
    const primary = series[0]
    const vals = primary?.values ?? []
    const { min, max } = niceBounds([...vals, ...refValues], false)
    const plotW = width - padL - padR
    const plotH = height - padT - padB
    const mapX = (i: number): number =>
      vals.length <= 1
        ? padL + plotW / 2
        : padL + (i / (vals.length - 1)) * plotW
    const mapY = (v: number): number =>
      padT + plotH - ((v - min) / (max - min || 1)) * plotH

    const pts = vals.map((v, i) => ({
      x: mapX(i),
      y: mapY(v),
      v,
      label: categories[i] ?? String(i + 1)
    }))
    const lineD = pts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${String(p.x)} ${String(p.y)}`)
      .join(" ")
    const areaD =
      pts.length > 0
        ? `${lineD} L ${String(pts[pts.length - 1]?.x ?? padL)} ${String(padT + plotH)} L ${String(pts[0]?.x ?? padL)} ${String(padT + plotH)} Z`
        : ""
    const lastPt = pts[pts.length - 1]
    const color = seriesColor(0)

    return h.svg
      .attrs({
        width: String(width),
        height: String(height),
        viewBox: `0 0 ${String(width)} ${String(height)}`,
        role: "img",
        "aria-label": block.ariaLabel
      })
      .children(
        renderReferenceLineY(h, block, mapY, padL, width - padR),
        areaD.length > 0 &&
          h.path.attrs({
            d: areaD,
            fill: color,
            "fill-opacity": "0.18"
          }),
        lineD.length > 0 &&
          h.path.attrs({
            d: lineD,
            fill: "none",
            stroke: color,
            "stroke-width": "2.25",
            "stroke-linecap": "round",
            "stroke-linejoin": "round"
          }),
        ...pts.map((p, idx) => {
          const isActive = activeIndex === idx
          const isEndpoint = idx === 0 || idx === pts.length - 1
          return h.circle
            .attrs({
              cx: String(p.x),
              cy: String(p.y),
              r: isActive ? "6" : isEndpoint ? "4" : "3.5",
              fill: isActive ? "var(--ev-fg)" : color,
              stroke: "var(--ev-code-bg)",
              "stroke-width": "1.5",
              "data-category": p.label,
              style: "cursor: pointer"
            })
            .on("pointerenter", ChartMessage.Preview({ index: idx }))
            .on("click", ChartMessage.SelectPoint({ index: idx }))
        }),
        lastPt !== undefined &&
          h.svgText
            .attrs({
              x: String(lastPt.x + 10),
              y: String(lastPt.y + 4),
              "text-anchor": "start",
              "font-size": "13",
              "font-weight": "600",
              fill: "var(--ev-fg)"
            })
            .children(formatNumber(lastPt.v, block.unit))
      )
  }

  const bars = block.chartType === "bar" || block.chartType === "grouped"
  const labelledBars = bars && catCount <= 8 && series.length <= 2
  const height = labelledBars ? 232 : 280
  const padL = labelledBars ? 8 : width < 400 && !block.unit ? 48 : 68
  const padR = labelledBars ? 8 : width < 400 ? 12 : 24
  const padT = 26
  const padB = 42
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
      if (delta === undefined) return
      const start = idx === 0 ? 0 : running
      const end = idx === 0 ? delta : running + delta
      running = end
      steps.push({ cat, start, end, delta, isFirst: idx === 0 })
    })
    const allVals = [...steps.flatMap((s) => [s.start, s.end]), ...refValues]
    const { min, max } = niceBounds(allVals, true)
    const mapY = (v: number): number =>
      padT + plotH - ((v - min) / (max - min || 1)) * plotH
    const ticks = buildTicks(min, max, 5)

    return h.svg
      .attrs({
        width: String(width),
        height: String(height),
        viewBox: `0 0 ${String(width)} ${String(height)}`,
        role: "img",
        "aria-label": block.ariaLabel
      })
      .children(
        ...ticks.map((tick) => {
          const y = mapY(tick)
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
              .children(formatNumber(tick, block.unit))
          )
        }),
        renderReferenceLineY(h, block, mapY, padL, width - padR),
        ...steps.map((step, idx) => {
          const barW = Math.min(54, slotW * 0.62)
          const cx = padL + idx * slotW + slotW / 2
          const y1 = mapY(step.start)
          const y2 = mapY(step.end)
          const topY = Math.min(y1, y2)
          const barH = Math.max(2, Math.abs(y2 - y1))
          const isActive = activeIndex === idx
          const fill = step.isFirst
            ? seriesColor(0)
            : step.delta >= 0
              ? "var(--ev-success)"
              : "var(--ev-danger)"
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
              h.rect.attrs({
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
                      ? formatNumber(step.delta, block.unit)
                      : formatSignedDelta(step.delta, block.unit)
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
    const ticks = buildTicks(min, max, 5)
    const barW = Math.min(56, slotW * 0.6)

    return h.svg
      .attrs({
        width: String(width),
        height: String(height),
        viewBox: `0 0 ${String(width)} ${String(height)}`,
        role: "img",
        "aria-label": block.ariaLabel
      })
      .children(
        ...ticks.map((tick) => {
          const y = mapY(tick)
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
              .children(formatNumber(tick, block.unit))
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
            if (v === undefined) return false as const
            const base = v >= 0 ? posAcc : negAcc
            const next = base + v
            if (v >= 0) posAcc = next
            else negAcc = next
            const yTop = mapY(Math.max(base, next))
            const yBot = mapY(Math.min(base, next))
            return h.rect.attrs({
              x: String(cx - barW / 2),
              y: String(yTop),
              width: String(barW),
              height: String(Math.max(1, yBot - yTop)),
              fill: seriesColor(sIdx),
              stroke: isActive ? "var(--ev-fg)" : "var(--ev-code-bg)",
              "stroke-width": isActive ? "1.5" : "0.75"
            })
          })
          const total = posAcc + negAcc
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
                  .children(
                    series.some((s) => s.values[cIdx] === undefined)
                      ? "—"
                      : formatNumber(total, block.unit)
                  ),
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

  const allSeriesVals = series.flatMap((s) => s.values)
  const includeZero =
    block.chartType === "bar" ||
    block.chartType === "grouped" ||
    block.chartType === "area"
  const { min, max } = niceBounds([...allSeriesVals, ...refValues], includeZero)
  const mapY = (v: number): number =>
    padT + plotH - ((v - min) / (max - min || 1)) * plotH
  const zeroY = mapY(0)
  const ticks = labelledBars ? [] : buildTicks(min, max, 5)

  if (block.chartType === "line" || block.chartType === "area") {
    const mapX = (idx: number): number =>
      catCount <= 1 ? padL + plotW / 2 : padL + (idx / (catCount - 1)) * plotW
    const baselineY = Math.min(padT + plotH, zeroY)

    return h.svg
      .attrs({
        width: String(width),
        height: String(height),
        viewBox: `0 0 ${String(width)} ${String(height)}`,
        role: "img",
        "aria-label": block.ariaLabel
      })
      .children(
        ...ticks.map((tick) => {
          const y = mapY(tick)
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
              .children(formatNumber(tick, block.unit))
          )
        }),
        renderReferenceLineY(h, block, mapY, padL, width - padR),
        ...series.map((s, sIdx) => {
          const color = seriesColor(sIdx)
          const pts = s.values.slice(0, categories.length).map((v, idx) => ({
            cat: categories[idx] ?? String(idx + 1),
            x: mapX(idx),
            y: mapY(v)
          }))
          const lineD = pts
            .map(
              (p, i) => `${i === 0 ? "M" : "L"} ${String(p.x)} ${String(p.y)}`
            )
            .join(" ")
          const areaD =
            block.chartType === "area" && pts.length > 0
              ? `${lineD} L ${String(pts[pts.length - 1]?.x ?? padL)} ${String(baselineY)} L ${String(pts[0]?.x ?? padL)} ${String(baselineY)} Z`
              : ""

          return h.g.children(
            areaD.length > 0 &&
              h.path.attrs({
                d: areaD,
                fill: color,
                "fill-opacity": "0.2"
              }),
            lineD.length > 0 &&
              h.path.attrs({
                d: lineD,
                fill: "none",
                stroke: color,
                "stroke-width": "2.25",
                "stroke-linecap": "round",
                "stroke-linejoin": "round"
              }),
            ...pts.map((p, index) => {
              const isActive = activeIndex === index
              return h.circle
                .attrs({
                  cx: String(p.x),
                  cy: String(p.y),
                  r: isActive ? "6.5" : "4.5",
                  fill: isActive ? "var(--ev-fg)" : color,
                  stroke: "var(--ev-code-bg)",
                  "stroke-width": "1.5",
                  "data-category": p.cat,
                  style: "cursor: pointer"
                })
                .on("pointerenter", ChartMessage.Preview({ index }))
                .on("click", ChartMessage.SelectPoint({ index }))
            })
          )
        }),
        ...categories.map((cat, idx) =>
          h.svgText
            .attrs({
              x: String(mapX(idx)),
              y: String(height - 14),
              "text-anchor": idx === catCount - 1 && idx > 0 ? "end" : "middle",
              "font-size": "12",
              fill: "var(--ev-fg-muted)"
            })
            .children(cat)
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
      ...ticks.map((tick) => {
        const y = mapY(tick)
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
            .children(formatNumber(tick, block.unit))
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
              if (v === undefined) return false as const
              const yVal = mapY(v)
              const topY = Math.min(zeroY, yVal)
              const barH = Math.max(2, Math.abs(yVal - zeroY))
              const bx = groupStart + sIdx * (barW + barGap)
              return h.g.children(
                h.rect.attrs({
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
                    .children(formatNumber(v, block.unit))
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
          ? `Select a row to compare with ${formatNumber(block.referenceLine.value, block.unit)}.`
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
                            .attr("style", "background: var(--ev-success)"),
                          "Increase"
                        ),
                      h.span
                        .class("ev-legend-item")
                        .children(
                          h.span
                            .class("ev-legend-swatch")
                            .attr("style", "background: var(--ev-danger)"),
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
                    )
              ),
          horizontal
            ? renderHorizontalBars(h, block, model.selected)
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
                h.th.attr("scope", "col").children("Category"),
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
                      .children(reading(s.values[idx], block.unit))
                  )
                )
              )
            )
          )
        )
      )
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
