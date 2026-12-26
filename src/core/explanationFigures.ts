import { Predicate } from "effect"
import { instantValue } from "../schema/explanation.js"
import type { ExplanationFigure, Instant } from "../schema/explanation.js"
import {
  formatAmount,
  formatNumber,
  plainText,
  textParts
} from "./explanation.js"
import { codeWidth, textWidth } from "./textWidth.js"

type FigureOf<Tag extends ExplanationFigure["_tag"]> = Extract<
  ExplanationFigure,
  { readonly _tag: Tag }
>
export type FitFigure = FigureOf<"Fit">
export type StepsFigure = FigureOf<"Steps">
export type TimelineFigure = FigureOf<"Timeline">
export type AmountsFigure = FigureOf<"Amounts">
export type LayersFigure = FigureOf<"Layers">
export type ViewsFigure = FigureOf<"Views">
export type DrawingFigure = FigureOf<"Drawing">

/* ---------- ROOM FOR WORDS ---------- */

/** The figure on a 360 px phone and on a 728 px page. A label is placed so that it fits on both. */
const PHONE = 328
const PAGE = 664

/** The column of names at the left, wide enough for the longest one up to a limit. */
const namesWidth = (names: ReadonlyArray<string>): number =>
  Math.round(
    Math.min(
      190,
      Math.max(112, ...names.map((name) => textWidth(name, "page") + 12))
    )
  )

/** Between two texts, or a bar and its value. */
const GAP = 10

/** Around the text inside a span, up to an edge or a line that crosses it. */
const INSIDE = 16

/** Between two places where a line can break. */
const BREAK = /\s+|(?<=\p{L}-)(?=\p{L})/u

type Side = "left" | "right"

/** The side of a line on which its label has room. Without room on either, the wider side, where the label wraps. */
const sideOfLine = (left: number, right: number, label: string): Side => {
  const needed = textWidth(label) + 12
  if (left >= needed) return "left"
  return right >= needed || right > left ? "right" : "left"
}

const sentence = (parts: ReadonlyArray<string>) =>
  parts.map((part) => plainText(part).replace(/([^.!?])$/u, "$1.")).join(" ")

const marked = (mark: boolean | undefined) => (mark ? " (marked)" : "")

/* ---------- FIT ---------- */

/** Each version has its own edge, by its place among the versions, so only equal versions close. */
export const fitVersions = ({ states }: FitFigure): ReadonlyArray<string> => [
  ...new Set(states.flatMap(({ left, right }) => [left.version, right.version]))
]

export const fits = ({ left, right }: FitFigure["states"][number]): boolean =>
  left.version === right.version

export const describeFit = (figure: FitFigure): string =>
  sentence(
    figure.states.flatMap((state) => {
      const half = (name: string, { name: part, version }: typeof state.left) =>
        `${name}: ${part} ${version}`
      return [
        `${state.when}, ${state.note}`,
        half(figure.left, state.left),
        half(figure.right, state.right),
        `The two ${fits(state) ? "fit" : "don’t fit"}`
      ]
    })
  )

/* ---------- STEPS ---------- */

type StepRow = StepsFigure["rows"][number]

export const isSkipped = ({ stop }: StepRow, index: number): boolean =>
  stop !== undefined && index >= stop.after

/** The stop line, as a share of the row, and the side on which its text has room. */
export const stopLine = ({ steps, stop }: StepRow) => {
  if (stop === undefined) return undefined
  const at = (stop.after / steps.length) * 100
  const left = (at / 100) * PHONE
  return {
    at,
    side: sideOfLine(left, PHONE - left, stop.text),
    text: stop.text
  }
}

/** On a phone, steps stand below each other when their words don't fit in columns. */
export const stepsStack = ({ rows }: StepsFigure): boolean =>
  rows.some(({ steps }) => {
    // The first step has a border at both sides, next to 16 px of padding.
    const room = PHONE / steps.length - 18
    return (
      steps.length > 4 ||
      steps.some(
        ({ text }) =>
          textWidth(text) > room * 3 ||
          text.split(BREAK).some((word) => textWidth(word) > room)
      )
    )
  })

/** Code can break inside a name. Any other word needs to fit in its column, or it is cut in two. */
const wordWithoutColumn = ({ rows }: StepsFigure) =>
  rows
    .flatMap(({ steps }) => {
      const room = PAGE / steps.length - 26
      return steps.flatMap(({ text }) =>
        textParts(text)
          .filter(({ code }) => !code)
          .flatMap((part) => part.text.split(BREAK))
          .filter((word) => textWidth(word, "page") > room)
      )
    })
    .at(0)

export const describeSteps = ({ rows }: StepsFigure): string =>
  sentence(
    rows.flatMap((row) => {
      const names = row.steps.map(({ text, mark }) => text + marked(mark))
      const { stop } = row
      if (stop === undefined) return [`${row.label}: ${names.join(", then ")}`]
      const missed = names.slice(stop.after)
      return [
        `${row.label}: ${names.slice(0, stop.after).join(", then ")}`,
        `There it ends: ${stop.text}`,
        ...(missed.length > 0 ? [`Not reached: ${missed.join(", ")}`] : [])
      ]
    })
  )

/* ---------- TIMELINE ---------- */

const formatInstant = (unit: string, at: Instant): string =>
  typeof at === "number" ? formatAmount(at, unit) : at

export const formatLength = (unit: string, from: Instant, to: Instant) => {
  const length = instantValue(unit, to) - instantValue(unit, from)
  if (unit !== "clock")
    return formatAmount(Number(length.toPrecision(12)), unit)
  const hours = Math.floor(length / 60)
  const minutes = length % 60
  return [
    hours > 0 ? `${String(hours)} h` : "",
    minutes > 0 || hours === 0 ? `${String(minutes)} min` : ""
  ]
    .filter((part) => part !== "")
    .join(" ")
}

/** A place on a scale, in percent, with the text that stands there. */
export interface PlacedText {
  readonly at: number
  readonly text: string
}

export interface TimelineSpan {
  readonly from: number
  readonly to: number
  readonly text: string
  readonly mark: boolean
  /** The span goes on past the edge of the scale, so it is drawn without an end. */
  readonly opens: boolean
  readonly runsOn: boolean
  /** A grey span without a start has no edge to stay clear of, so its text begins where the scale does. */
  readonly flush: boolean
  /** The next span begins where this one ends. */
  readonly meetsNext: boolean
  /** Inside the span or beside it, to the right or left of `at`. Without room for either, centred on `at` below the lane. */
  readonly label:
    | { readonly place: "inside"; readonly at: number }
    | {
        readonly place: "beside"
        readonly at: number
        readonly side: Side
      }
    | {
        readonly place: "under"
        readonly at: number
        readonly width: { readonly phone: number; readonly page: number }
        /** The label before it stands in the way. */
        readonly blocked: boolean
      }
}

export interface PlacedLine extends PlacedText {
  readonly side: Side
}

/** Keeps the last text, then the first, then each one between them that has room on a phone. The mark of a tick stays without its text. */
const layoutTicks = (
  ticks: ReadonlyArray<PlacedText>
): ReadonlyArray<Partial<PlacedText> & Pick<PlacedText, "at">> => {
  const placed = ticks.map(({ at, text }) => {
    const width = codeWidth(text)
    const centre = (at / 100) * PHONE
    const left = Math.min(Math.max(0, centre - width / 2), PHONE - width)
    return { at, text, left, right: left + width }
  })
  const [first, ...others] = placed
  const kept = new Set<PlacedText>()
  let free = Number.POSITIVE_INFINITY
  for (const tick of others.reverse()) {
    const last = kept.size === 0
    const meetsFirst = first !== undefined && first.right + GAP > tick.left
    if (tick.right + GAP > free || (meetsFirst && !last)) continue
    kept.add(tick)
    free = tick.left
  }
  if (first && first.right + GAP <= free) kept.add(first)
  return placed.map((tick) =>
    kept.has(tick) ? { at: tick.at, text: tick.text } : { at: tick.at }
  )
}

export const layoutTimeline = (figure: TimelineFigure) => {
  const { unit, moment } = figure
  const start = instantValue(unit, figure.from)
  const range = instantValue(unit, figure.to) - start
  const place = (at: Instant) =>
    ((instantValue(unit, at) - start) / range) * 100
  const share = (px: number) => (px / PHONE) * 100
  const pixels = (at: number) => (at / 100) * PHONE
  const line = moment ? place(moment.at) : undefined
  // A scale that starts at zero starts with the thing itself. Any other one shows a piece of a longer time.
  const isPiece = unit === "clock" || start !== 0

  const momentText = moment
    ? `${moment.text} \`${formatInstant(unit, moment.at)}\``
    : ""

  const layoutSpans = (
    spans: TimelineFigure["panels"][number]["lanes"][number]["spans"]
  ): ReadonlyArray<TimelineSpan> => {
    // How far the spans and labels before this one reach, in the lane and below it.
    let taken = 0
    let takenBelow = 0
    return spans.map((span, index) => {
      const from = place(span.from)
      const to = place(span.to)
      const next = spans[index + 1]
      const nextFrom = next ? place(next.from) : 100
      const needed = share(textWidth(span.text) + INSIDE)
      const cut = (low: number, high: number) =>
        line !== undefined && line > low && line < high

      const label = ((): TimelineSpan["label"] => {
        if (to - from >= needed && !cut(from, from + needed))
          return { place: "inside", at: from }
        if (line !== undefined && cut(from, to) && to - line >= needed)
          return { place: "inside", at: line }
        const roomAfter = cut(to, nextFrom) ? (line ?? nextFrom) : nextFrom
        if (roomAfter - to >= needed)
          return { place: "beside", at: to, side: "right" }
        const roomBefore = cut(taken, from) ? (line ?? taken) : taken
        if (from - roomBefore >= needed)
          return { place: "beside", at: from, side: "left" }
        const at = (from + to) / 2
        const width = {
          phone: Math.ceil(textWidth(span.text)) + 4,
          page: Math.ceil(textWidth(span.text, "page")) + 4
        }
        const low = Math.min(Math.max(0, at - needed / 2), 100 - needed)
        const blocked = low < takenBelow
        takenBelow = low + needed
        return { place: "under", at, width, blocked }
      })()
      taken =
        label.place === "beside" && label.side === "right" ? to + needed : to

      const mark = span.mark === true
      const opens = isPiece && from === 0
      return {
        from,
        to,
        text: span.text,
        mark,
        opens,
        runsOn: to === 100,
        flush: opens && !mark && label.at === from && line !== from,
        meetsNext: next !== undefined && nextFrom === to,
        label
      }
    })
  }

  return {
    names: namesWidth(
      figure.panels.flatMap(({ lanes }) => lanes.map(({ name }) => name))
    ),
    ticks: layoutTicks(
      // Only the last number carries the unit, so that the others have room.
      figure.ticks.map((tick, index) => ({
        at: place(tick),
        text:
          typeof tick === "number" && index < figure.ticks.length - 1
            ? formatNumber(tick)
            : formatInstant(unit, tick)
      }))
    ),
    moment:
      line === undefined
        ? undefined
        : {
            at: line,
            text: momentText,
            side: sideOfLine(pixels(line), PHONE - pixels(line), momentText)
          },
    panels: figure.panels.map(({ label, lanes, gap }) => ({
      label,
      lanes: lanes.map(({ name, spans }) => ({
        name,
        spans: layoutSpans(spans)
      })),
      gap: gap && {
        from: place(gap.from),
        to: place(gap.to),
        text: formatLength(unit, gap.from, gap.to)
      }
    }))
  }
}

export const describeTimeline = ({
  unit,
  moment,
  panels
}: TimelineFigure): string => {
  const show = (at: Instant) => formatInstant(unit, at)
  return sentence([
    ...panels.flatMap(({ label, lanes, gap }) => [
      label,
      ...lanes.map(
        ({ name, spans }) =>
          `${name}: ${spans
            .map(
              ({ from, to, text, mark }) =>
                `${text}${marked(mark)} from ${show(from)} to ${show(to)}`
            )
            .join(", ")}`
      ),
      ...(gap
        ? [
            `Shaded, ${show(gap.from)} to ${show(gap.to)}: ${formatLength(unit, gap.from, gap.to)}`
          ]
        : [])
    ]),
    ...(moment ? [`The line: ${moment.text} ${show(moment.at)}`] : [])
  ])
}

/* ---------- AMOUNTS ---------- */

/** The widest amount that leaves a bar about half of a phone. */
const WIDEST_AMOUNT = 172

export const layoutAmounts = ({ unit, rows, limit }: AmountsFigure) => {
  const largest = Math.max(limit?.value ?? 0, ...rows.map(({ value }) => value))
  const texts = rows.map(({ value }) => formatAmount(value, unit))
  const longest = texts.reduce((a, b) => (codeWidth(b) > codeWidth(a) ? b : a))
  const names = namesWidth(
    rows.flatMap(({ label, note = "" }) => [label, note])
  )
  // The scale ends where the longest value still fits beside the longest bar.
  const phone = PHONE - GAP - codeWidth(longest)
  const page = PAGE - names - GAP - codeWidth(longest, "page")
  const line = limit ? (limit.value / largest) * 100 : undefined
  const lineText = limit
    ? `${limit.text} \`${formatAmount(limit.value, unit)}\``
    : ""

  return {
    names,
    /** What to keep free at the right for the values. */
    keep: {
      phone: Math.ceil(codeWidth(longest)) + GAP,
      page: Math.ceil(codeWidth(longest, "page")) + GAP
    },
    limit:
      line === undefined
        ? undefined
        : {
            at: line,
            text: lineText,
            // Its label stands above the bars, where the room for their values is free too.
            side: sideOfLine(
              (line / 100) * phone,
              PHONE - (line / 100) * phone,
              lineText
            )
          },
    rows: rows.map(({ label, value, note, mark }, index) => {
      const width = (value / largest) * 100
      const text = texts[index] ?? ""
      const needed = GAP + codeWidth(text, "page") + 6
      const crossed = [phone, page].some(
        (room) =>
          line !== undefined &&
          width <= line &&
          ((line - width) / 100) * room < needed
      )
      // A value that would stand on the limit line moves into its bar. When the bar is too short, it breaks the line.
      const inside = crossed && (width / 100) * phone >= needed + GAP
      return {
        label,
        note,
        text,
        width,
        mark: mark === true,
        inside
      }
    })
  }
}

export const describeAmounts = ({ unit, rows, limit }: AmountsFigure): string =>
  sentence([
    ...rows.map(
      ({ label, note, value, mark }) =>
        `${label}${note === undefined ? "" : `, ${note}`}: ${formatAmount(value, unit)}${marked(mark)}${
          limit === undefined
            ? ""
            : value > limit.value
              ? ", over the line"
              : value < limit.value
                ? ", under the line"
                : ", on the line"
        }`
    ),
    ...(limit
      ? [`The line: ${limit.text} ${formatAmount(limit.value, unit)}`]
      : [])
  ])

/* ---------- LAYERS ---------- */

export const layersNamesWidth = ({ layers }: LayersFigure): number =>
  namesWidth(layers.map(({ name }) => name))

/* ---------- ROOM ---------- */

/** Says which words of a figure have no place, or nothing when all of them do. */
export const withoutRoom = (figure: ExplanationFigure): string | undefined => {
  if (Predicate.isTagged(figure, "Amounts")) {
    const { unit, rows } = figure
    const long = rows
      .map(({ value }) => formatAmount(value, unit))
      .find((text) => codeWidth(text) > WIDEST_AMOUNT)
    return long === undefined
      ? undefined
      : `"${long}" is too long to stand beside a bar. Use a shorter unit, or a larger one.`
  }
  if (Predicate.isTagged(figure, "Steps")) {
    const word = wordWithoutColumn(figure)
    return word === undefined
      ? undefined
      : `"${word}" is too long for a row with this many steps. Use a shorter word or fewer steps.`
  }
  if (!Predicate.isTagged(figure, "Timeline")) return undefined
  const blocked = layoutTimeline(figure)
    .panels.flatMap(({ lanes }) => lanes.flatMap(({ spans }) => spans))
    .find(({ label }) => label.place === "under" && label.blocked)
  return blocked === undefined
    ? undefined
    : `"${blocked.text}" has no room near its span on a phone. Shorten the labels, join two spans or leave one out.`
}

export const describeLayers = ({ layers }: LayersFigure): string =>
  sentence([
    "From top to bottom",
    ...layers.flatMap(({ name, parts, passes }) => [
      `${name}: ${parts.map(({ text, mark }) => text + marked(mark)).join(", ")}`,
      ...(passes === undefined ? [] : [`Passed down: ${passes}`])
    ])
  ])
