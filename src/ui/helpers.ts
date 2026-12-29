import { BigDecimal } from "effect"
import type { Html } from "effect/ui/html"
import type { PanelBlock } from "../schema/blocks.js"
import { SERIES_COLORS } from "../schema/common.js"
import type { Badge, Callout, Tone } from "../schema/common.js"

interface TonePalette {
  readonly fill: string
  readonly stroke: string
  readonly text: string
}

export const toneColors = (tone?: Tone): TonePalette => {
  switch (tone) {
    case "accent":
      return {
        fill: "var(--ev-accent-tint)",
        stroke: "var(--ev-accent)",
        text: "var(--ev-accent-text)"
      }
    case "ok":
      return {
        fill: "var(--ev-success-tint)",
        stroke: "var(--ev-success)",
        text: "var(--ev-success)"
      }
    case "warn":
      return {
        fill: "var(--ev-warn-tint)",
        stroke: "var(--ev-warn)",
        text: "var(--ev-warn)"
      }
    case "danger":
      return {
        fill: "var(--ev-danger-tint)",
        stroke: "var(--ev-danger)",
        text: "var(--ev-danger)"
      }
    case "default":
    case undefined:
      return {
        fill: "var(--ev-raised)",
        stroke: "var(--ev-border-strong)",
        text: "var(--ev-fg)"
      }
  }
}

export const seriesColor = (index: number) =>
  `var(--ev-chart-${String((Math.max(0, index) % SERIES_COLORS) + 1)})`

const numberFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2
})
const measurementFormatter = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 17
})
const smallFormatter = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 2
})

const formatUnitSuffix = (formatted: string, unit?: string): string => {
  if (unit === undefined || unit.length === 0) return formatted
  if (unit === "%" || unit === "°") return `${formatted}${unit}`
  if (unit === "$" || unit === "€" || unit === "£")
    return formatted.startsWith("-")
      ? `-${unit}${formatted.slice(1)}`
      : `${unit}${formatted}`
  return `${formatted} ${unit}`
}

export const formatNumber = (
  value: number,
  unit?: string,
  formatter = Math.abs(value) < 0.01 ? smallFormatter : numberFormatter
): string => {
  if (!Number.isFinite(value)) return "—"
  const normalized = Object.is(value, -0) ? 0 : value
  return formatUnitSuffix(formatter.format(normalized), unit)
}

export const formatMeasurement = (value: number, unit?: string) =>
  formatNumber(value, unit, measurementFormatter)

export const formatSignedDelta = (
  value: number,
  unit?: string,
  formatter?: Intl.NumberFormat
): string => {
  if (!Number.isFinite(value)) return "—"
  const sign = value > 0 ? "+" : value < 0 ? "-" : ""
  return sign + formatNumber(Math.abs(value), unit, formatter)
}

export const difference = (after: number, before: number) =>
  BigDecimal.toNumberUnsafe(
    BigDecimal.subtract(
      BigDecimal.fromNumberUnsafe(after),
      BigDecimal.fromNumberUnsafe(before)
    )
  )

export const formatDifference = (
  value: number,
  unit?: string,
  style: "signed" | "compact" | "magnitude" = "signed"
) => {
  const suffix =
    unit !== "%"
      ? unit
      : style === "compact"
        ? "pp"
        : Math.abs(value) === 1
          ? "percentage point"
          : "percentage points"
  return style === "magnitude"
    ? formatMeasurement(Math.abs(value), suffix)
    : formatSignedDelta(value, suffix, measurementFormatter)
}

export const deltaClass = (value: number, higherIsBetter?: boolean) =>
  value === 0 || !Number.isFinite(value) || higherIsBetter === undefined
    ? false
    : value > 0 === higherIsBetter
      ? "ev-delta-pos"
      : "ev-delta-neg"

export const renderBadges = <M>(
  h: Html.H<M>,
  badges: ReadonlyArray<Badge> | undefined
) => {
  if (badges === undefined || badges.length === 0) return false as const
  return h.div
    .class("ev-badges")
    .children(
      ...badges.map((badge) =>
        h.span
          .class(
            "ev-badge",
            badge.tone !== undefined &&
              badge.tone !== "default" &&
              `ev-badge-${badge.tone}`
          )
          .children(badge.label)
      )
    )
}

export const panelHeading = <M>(
  h: Html.H<M>,
  block: Pick<PanelBlock, "title" | "subtitle" | "badges">
) =>
  h.div
    .class("ev-panel-head")
    .children(
      h.div.children(
        h.h2.class("ev-title").children(block.title),
        block.subtitle !== undefined &&
          h.p.class("ev-sub").children(block.subtitle)
      ),
      renderBadges(h, block.badges)
    )

export const checklistItems = <M>(h: Html.H<M>, items: ReadonlyArray<string>) =>
  items.map((item) =>
    h.li.children(
      h.label.children(h.input.attr("type", "checkbox"), h.span.children(item))
    )
  )

export const renderCallout = <M>(
  h: Html.H<M>,
  callout: Callout | undefined
) => {
  if (callout === undefined) return false as const
  const toneClass =
    callout.tone !== undefined && callout.tone !== "info"
      ? `ev-callout-${callout.tone}`
      : false
  return h.div
    .class("ev-callout", toneClass)
    .children(
      callout.title !== undefined && h.strong(callout.title),
      callout.title !== undefined && " ",
      callout.text
    )
}
