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
  activeLabel: Schema.String
})

const ChartMessage = UiSchema.TaggedEnum({
  SelectPoint: { label: Schema.String },
  ClearPoint: {}
})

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
  const label =
    ref.label !== undefined
      ? `${ref.label}: ${formatNumber(ref.value, block.unit)}`
      : formatNumber(ref.value, block.unit)
  return h.g.children(
    h.line.attrs({
      x1: String(plotLeft),
      y1: String(y),
      x2: String(plotRight),
      y2: String(y),
      stroke: "var(--ev-warn)",
      "stroke-width": "1.5",
      "stroke-dasharray": "5 4"
    }),
    h.svgText
      .attrs({
        x: String(plotRight - 4),
        y: String(y - 6),
        "text-anchor": "end",
        "font-size": "12",
        "font-weight": "500",
        fill: "var(--ev-warn)"
      })
      .children(label)
  )
}

const renderReferenceLineX = (
  h: Html.H<typeof ChartMessage.Type>,
  block: ChartBlock,
  mapX: (v: number) => number,
  plotTop: number,
  plotBottom: number
) => {
  const ref = block.referenceLine
  if (ref === undefined) return false as const
  const x = mapX(ref.value)
  const label =
    ref.label !== undefined
      ? `${ref.label}: ${formatNumber(ref.value, block.unit)}`
      : formatNumber(ref.value, block.unit)
  return h.g.children(
    h.line.attrs({
      x1: String(x),
      y1: String(plotTop),
      x2: String(x),
      y2: String(plotBottom),
      stroke: "var(--ev-warn)",
      "stroke-width": "1.5",
      "stroke-dasharray": "5 4"
    }),
    h.svgText
      .attrs({
        x: String(x + 6),
        y: String(plotTop + 14),
        "text-anchor": "start",
        "font-size": "12",
        "font-weight": "500",
        fill: "var(--ev-warn)"
      })
      .children(label)
  )
}

const renderChartSvg = (
  h: Html.H<typeof ChartMessage.Type>,
  block: ChartBlock,
  activeLabel: string
) => {
  const categories = block.categories
  const series = block.series
  const catCount = Math.max(1, categories.length)
  const refValues =
    block.referenceLine !== undefined ? [block.referenceLine.value] : []

  if (block.chartType === "sparkline") {
    const width = 620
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
          const isActive = activeLabel === p.label
          const isEndpoint = idx === 0 || idx === pts.length - 1
          return h.circle
            .attrs({
              cx: String(p.x),
              cy: String(p.y),
              r: isActive ? "6" : isEndpoint ? "4" : "3.5",
              fill: isActive ? "var(--ev-fg)" : color,
              stroke: "var(--ev-code-bg)",
              "stroke-width": "1.5",
              tabindex: "0",
              style: "cursor: pointer"
            })
            .on("pointerenter", ChartMessage.SelectPoint({ label: p.label }))
            .on("focus", ChartMessage.SelectPoint({ label: p.label }))
            .on("click", ChartMessage.SelectPoint({ label: p.label }))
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

  if (block.chartType === "hbar") {
    const width = 620
    const rowH = 38
    const padL = 136
    const padR = 84
    const padT = 20
    const padB = 36
    const height = padT + catCount * rowH + padB
    const primary = series[0]
    const vals = primary?.values ?? []
    const { min, max } = niceBounds([...vals, ...refValues], true)
    const plotW = width - padL - padR
    const mapX = (v: number): number =>
      padL + ((v - min) / (max - min || 1)) * plotW
    const zeroX = mapX(0)
    const ticks = buildTicks(min, max, 5)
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
        ...ticks.map((tick) => {
          const x = mapX(tick)
          return h.g.children(
            h.line.attrs({
              x1: String(x),
              y1: String(padT),
              x2: String(x),
              y2: String(height - padB),
              stroke: "var(--ev-hairline)",
              "stroke-width": "1"
            }),
            h.svgText
              .attrs({
                x: String(x),
                y: String(height - 12),
                "text-anchor": "middle",
                "font-size": "12",
                fill: "var(--ev-fg-muted)"
              })
              .children(formatNumber(tick, block.unit))
          )
        }),
        renderReferenceLineX(h, block, mapX, padT, height - padB),
        ...categories.map((cat, idx) => {
          const v = vals[idx] ?? 0
          const y = padT + idx * rowH + 6
          const barH = rowH - 12
          const xVal = mapX(v)
          const barX = Math.min(zeroX, xVal)
          const barW = Math.max(2, Math.abs(xVal - zeroX))
          const isActive = activeLabel === cat
          return h.g
            .attrs({ tabindex: "0", style: "cursor: pointer" })
            .on("pointerenter", ChartMessage.SelectPoint({ label: cat }))
            .on("focus", ChartMessage.SelectPoint({ label: cat }))
            .on("click", ChartMessage.SelectPoint({ label: cat }))
            .children(
              h.svgText
                .attrs({
                  x: String(padL - 10),
                  y: String(y + barH / 2 + 4),
                  "text-anchor": "end",
                  "font-size": "12",
                  "font-weight": isActive ? "600" : "500",
                  fill: "var(--ev-fg)"
                })
                .children(cat),
              h.rect.attrs({
                x: String(barX),
                y: String(y),
                width: String(barW),
                height: String(barH),
                rx: "4",
                fill: color,
                stroke: isActive ? "var(--ev-fg)" : "none",
                "stroke-width": isActive ? "2" : "0"
              }),
              h.svgText
                .attrs({
                  x: String(barX + barW + 8),
                  y: String(y + barH / 2 + 4),
                  "text-anchor": "start",
                  "font-size": "12",
                  "font-weight": "500",
                  fill: "var(--ev-fg)"
                })
                .children(formatNumber(v, block.unit))
            )
        })
      )
  }

  const width = 620
  const height = 280
  const padL = 68
  const padR = 24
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
    categories.forEach((cat, idx) => {
      const delta = vals[idx] ?? 0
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
          const barW = Math.max(18, Math.min(54, slotW * 0.62))
          const cx = padL + idx * slotW + slotW / 2
          const y1 = mapY(step.start)
          const y2 = mapY(step.end)
          const topY = Math.min(y1, y2)
          const barH = Math.max(2, Math.abs(y2 - y1))
          const isActive = activeLabel === step.cat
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
            .attrs({ tabindex: "0", style: "cursor: pointer" })
            .on("pointerenter", ChartMessage.SelectPoint({ label: step.cat }))
            .on("focus", ChartMessage.SelectPoint({ label: step.cat }))
            .on("click", ChartMessage.SelectPoint({ label: step.cat }))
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
                rx: "4",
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
    const barW = Math.max(18, Math.min(56, slotW * 0.6))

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
          const isActive = activeLabel === cat
          let posAcc = 0
          let negAcc = 0
          const rects = series.map((s, sIdx) => {
            const v = s.values[cIdx] ?? 0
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
              rx: "2",
              fill: seriesColor(sIdx),
              stroke: isActive ? "var(--ev-fg)" : "var(--ev-code-bg)",
              "stroke-width": isActive ? "1.5" : "0.75"
            })
          })
          const total = posAcc + negAcc
          return h.g
            .attrs({ tabindex: "0", style: "cursor: pointer" })
            .on("pointerenter", ChartMessage.SelectPoint({ label: cat }))
            .on("focus", ChartMessage.SelectPoint({ label: cat }))
            .on("click", ChartMessage.SelectPoint({ label: cat }))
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
                  .children(formatNumber(total, block.unit)),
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
  const ticks = buildTicks(min, max, 5)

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
          const pts = categories.map((cat, idx) => ({
            cat,
            v: s.values[idx] ?? 0,
            x: mapX(idx),
            y: mapY(s.values[idx] ?? 0)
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
            ...pts.map((p) => {
              const isActive = activeLabel === p.cat
              return h.circle
                .attrs({
                  cx: String(p.x),
                  cy: String(p.y),
                  r: isActive ? "6.5" : "4.5",
                  fill: isActive ? "var(--ev-fg)" : color,
                  stroke: "var(--ev-code-bg)",
                  "stroke-width": "1.5",
                  tabindex: "0",
                  style: "cursor: pointer"
                })
                .on("pointerenter", ChartMessage.SelectPoint({ label: p.cat }))
                .on("focus", ChartMessage.SelectPoint({ label: p.cat }))
                .on("click", ChartMessage.SelectPoint({ label: p.cat }))
            })
          )
        }),
        ...categories.map((cat, idx) =>
          h.svgText
            .attrs({
              x: String(mapX(idx)),
              y: String(height - 14),
              "text-anchor": "middle",
              "font-size": "12",
              fill: "var(--ev-fg-muted)"
            })
            .children(cat)
        )
      )
  }

  const seriesCount = Math.max(1, block.chartType === "bar" ? 1 : series.length)
  const visibleSeries = block.chartType === "bar" ? series.slice(0, 1) : series
  const groupW = Math.min(slotW * 0.76, seriesCount * 42)
  const barGap = seriesCount > 1 ? 4 : 0
  const barW = Math.max(10, (groupW - barGap * (seriesCount - 1)) / seriesCount)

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
        const groupStart = cx - groupW / 2
        const isActive = activeLabel === cat
        return h.g
          .attrs({ tabindex: "0", style: "cursor: pointer" })
          .on("pointerenter", ChartMessage.SelectPoint({ label: cat }))
          .on("focus", ChartMessage.SelectPoint({ label: cat }))
          .on("click", ChartMessage.SelectPoint({ label: cat }))
          .children(
            ...visibleSeries.map((s, sIdx) => {
              const v = s.values[cIdx] ?? 0
              const yVal = mapY(v)
              const topY = Math.min(zeroY, yVal)
              const barH = Math.max(2, Math.abs(yVal - zeroY))
              const bx = groupStart + sIdx * (barW + barGap)
              const showDirect =
                categories.length <= 8 && visibleSeries.length <= 2
              return h.g.children(
                h.rect.attrs({
                  x: String(bx),
                  y: String(topY),
                  width: String(barW),
                  height: String(barH),
                  rx: "4",
                  fill: seriesColor(sIdx),
                  stroke: isActive ? "var(--ev-fg)" : "none",
                  "stroke-width": isActive ? "2" : "0"
                }),
                showDirect &&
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
    activeLabel: ""
  }),
  update: {
    SelectPoint: ($, { label }) => $.evolve({ activeLabel: label }),
    ClearPoint: ($) => $.evolve({ activeLabel: "" })
  },
  view: (h, model) => {
    const { block } = h.props
    const activeIndex = block.categories.indexOf(model.activeLabel)
    const readoutText =
      activeIndex >= 0
        ? `${model.activeLabel}: ${block.series
            .map((s) => {
              const v = s.values[activeIndex] ?? 0
              return `${s.name} ${formatNumber(v, block.unit)}`
            })
            .join(" · ")}`
        : "Hover, focus, or click a bar or point to inspect exact values."

    const showLegend =
      block.series.length > 1 || block.chartType === "waterfall"

    const chartBody = [
      h.div
        .class("ev-chart-box")
        .children(
          showLegend &&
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
                  : block.series.map((s, idx) =>
                      h.span
                        .class("ev-legend-item")
                        .children(
                          h.span
                            .class("ev-legend-swatch")
                            .attr("style", `background: ${seriesColor(idx)}`),
                          s.name
                        )
                    ))
              ),
          renderChartSvg(h, block, model.activeLabel),
          h.div
            .class("ev-chart-readout")
            .attr("style", "font-variant-numeric: tabular-nums")
            .attr("aria-live", "polite")
            .children(readoutText)
        ),
      block.source !== undefined &&
        h.div.class("ev-chart-source").children(`Source: ${block.source}`),
      h.details
        .class("ev-fold")
        .children(
          h.summary("Data table"),
          h.div
            .class("ev-table-wrap")
            .children(
              h.table
                .class("ev-table")
                .children(
                  h.thead.children(
                    h.tr.children(
                      h.th("Category"),
                      ...block.series.map((s) =>
                        h.th.class("ev-num").children(s.name)
                      )
                    )
                  ),
                  h.tbody.children(
                    ...block.categories.map((cat, idx) =>
                      h.tr.children(
                        h.td(cat),
                        ...block.series.map((s) =>
                          h.td
                            .class("ev-num")
                            .children(
                              formatNumber(s.values[idx] ?? 0, block.unit)
                            )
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
