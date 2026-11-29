import type { Html } from "@effect/ui/html"
import type { Badge, Callout, Tone } from "../schema/common.js"

export interface TonePalette {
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

const numberFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2
})

const formatUnitSuffix = (formatted: string, unit?: string): string => {
  if (unit === undefined || unit.length === 0) return formatted
  if (unit === "%" || unit === "°") return `${formatted}${unit}`
  if (unit === "$" || unit === "€" || unit === "£") return `${unit}${formatted}`
  return `${formatted} ${unit}`
}

export const formatNumber = (value: number, unit?: string): string => {
  if (!Number.isFinite(value)) return "—"
  const normalized = Object.is(value, -0) ? 0 : value
  return formatUnitSuffix(numberFormatter.format(normalized), unit)
}

export const formatSignedDelta = (value: number, unit?: string): string => {
  if (!Number.isFinite(value)) return "—"
  const normalized = Object.is(value, -0) ? 0 : value
  if (normalized === 0) return formatNumber(0, unit)
  const sign = normalized > 0 ? "+" : "-"
  return `${sign}${formatNumber(Math.abs(normalized), unit)}`
}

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
