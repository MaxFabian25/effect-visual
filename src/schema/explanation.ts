import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { SpecDecodeError } from "../errors.js"
import { FigureDrawingSchema } from "./figure.js"

const words = (message: string) =>
  Schema.String.check(Schema.isPattern(/\S/u, { message }))
const text = words("Write some text here.")
const lines = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const between = (min: number, max: number) =>
  [Schema.isMinLength(min), Schema.isMaxLength(max)] as const

/** Set on the one thing a reader should look at. It is drawn in blue, and it means the same in every figure of a page. */
const mark = Schema.optionalKey(Schema.Boolean)

/* ---------- FIGURES ---------- */

const MAX_VERSIONS = 3

/** Two parts that only work together while both stand at the same version. */
export const FitFigureSchema = Schema.TaggedStruct("Fit", {
  left: text,
  right: text,
  /** The version drawn in blue. */
  newest: text,
  states: Schema.Array(
    Schema.Struct({
      when: text,
      note: text,
      left: Schema.Struct({ name: text, version: text }),
      right: Schema.Struct({ name: text, version: text })
    })
  ).check(...between(1, 4))
}).check(
  Schema.makeFilter(({ newest, states }) => {
    const versions = new Set(
      states.flatMap(({ left, right }) => [left.version, right.version])
    )
    if (versions.size > MAX_VERSIONS)
      return `A Fit figure can tell ${String(MAX_VERSIONS)} versions apart, and this one has ${String(versions.size)}. Leave out a state.`
    return (
      versions.has(newest) || {
        path: ["newest"],
        issue: "Name a version that one of the halves has."
      }
    )
  })
)

/** The same steps in one or more orders, and the point where a run stops. */
export const StepsFigureSchema = Schema.TaggedStruct("Steps", {
  rows: Schema.Array(
    Schema.Struct({
      label: text,
      steps: Schema.Array(Schema.Struct({ text, mark })).check(
        ...between(2, 5)
      ),
      /** `after` counts steps, so 1 stops the run after the first one. */
      stop: Schema.optionalKey(Schema.Struct({ after: Schema.Int, text }))
    }).check(
      Schema.makeFilter(
        ({ steps, stop }) =>
          stop === undefined ||
          (stop.after >= 1 && stop.after <= steps.length) || {
            path: ["stop", "after"],
            issue: `Stop after one of the ${String(steps.length)} steps, counted from 1.`
          }
      )
    )
  ).check(...between(1, 3))
})

/** A time of day ("09:49") when the unit is "clock", otherwise a number in the unit. */
const instant = Schema.Union([Schema.Finite, Schema.String])
export type Instant = typeof instant.Type

/** Where an instant lies on its scale, in minutes for "clock", or NaN when it doesn't suit the unit. */
export const instantValue = (unit: string, at: Instant): number => {
  if (unit !== "clock") return typeof at === "number" ? at : Number.NaN
  const time = /^([01]\d|2[0-3]):([0-5]\d)$/u.exec(String(at))
  return time ? Number(time[1]) * 60 + Number(time[2]) : Number.NaN
}

/** When things happen in several places, on one shared scale. */
export const TimelineFigureSchema = Schema.TaggedStruct("Timeline", {
  unit: text,
  from: instant,
  to: instant,
  ticks: Schema.Array(instant).check(Schema.isMaxLength(6)),
  moment: Schema.optionalKey(Schema.Struct({ at: instant, text })),
  panels: Schema.Array(
    Schema.Struct({
      label: text,
      lanes: Schema.Array(
        Schema.Struct({
          name: text,
          spans: Schema.Array(
            Schema.Struct({ from: instant, to: instant, text, mark })
          ).check(...between(1, 6))
        })
      ).check(...between(1, 6)),
      /** The stretch the figure is about. The page shades it and works out how long it is. */
      gap: Schema.optionalKey(Schema.Struct({ from: instant, to: instant }))
    })
  ).check(...between(1, 3))
}).check(
  Schema.makeFilter(({ unit, from, to, ticks, moment, panels }) => {
    const value = (at: Instant) => instantValue(unit, at)
    const start = value(from)
    const end = value(to)
    const wrong = (path: ReadonlyArray<PropertyKey>, at: Instant) => {
      if (Number.isNaN(value(at)))
        return {
          path,
          issue:
            unit === "clock"
              ? `Write the time of day as HH:MM, not "${String(at)}".`
              : `Write a number of ${unit}, not "${String(at)}".`
        }
      return value(at) < start || value(at) > end
        ? { path, issue: "Keep this between from and to." }
        : undefined
    }

    const scale = wrong(["from"], from) ?? wrong(["to"], to)
    if (Number.isNaN(start) || Number.isNaN(end)) return scale
    if (start >= end)
      return { path: ["to"], issue: "End the scale after it starts." }
    if (!Number.isFinite(end - start))
      return { path: ["to"], issue: "Use a finite range." }

    for (const [index, tick] of ticks.entries()) {
      const path = ["ticks", index]
      const problem = wrong(path, tick)
      if (problem) return problem
      const before = ticks[index - 1]
      if (before !== undefined && value(before) >= value(tick))
        return { path, issue: "Put the ticks in order of time." }
    }
    if (moment) {
      const problem = wrong(["moment", "at"], moment.at)
      if (problem) return problem
    }

    for (const [index, { lanes, gap }] of panels.entries()) {
      const panel = ["panels", index]
      if (gap) {
        const problem =
          wrong([...panel, "gap", "from"], gap.from) ??
          wrong([...panel, "gap", "to"], gap.to)
        if (problem) return problem
        if (value(gap.from) > value(gap.to))
          return {
            path: [...panel, "gap"],
            issue: "End the gap after it starts."
          }
      }
      for (const [row, { spans }] of lanes.entries()) {
        let free = start
        for (const [column, span] of spans.entries()) {
          const path = [...panel, "lanes", row, "spans", column]
          const problem =
            wrong([...path, "from"], span.from) ??
            wrong([...path, "to"], span.to)
          if (problem) return problem
          if (value(span.from) >= value(span.to))
            return { path, issue: "End the span after it starts." }
          if (value(span.from) < free)
            return {
              path,
              issue:
                "Put the spans of a lane in order, each one after the last has ended."
            }
          free = value(span.to)
        }
      }
    }
    return undefined
  })
)

/** Amounts of one thing, drawn from zero on one scale. */
export const AmountsFigureSchema = Schema.TaggedStruct("Amounts", {
  unit: text,
  rows: Schema.Array(
    Schema.Struct({
      label: text,
      value: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
      note: Schema.optionalKey(text),
      mark
    })
  ).check(...between(2, 6)),
  limit: Schema.optionalKey(
    Schema.Struct({
      value: Schema.Finite.check(Schema.isGreaterThan(0)),
      text
    })
  )
}).check(
  Schema.makeFilter(
    ({ rows }) =>
      rows.some(({ value }) => value > 0) || {
        path: ["rows"],
        issue: "Give at least one row a value above zero."
      }
  )
)

/** The parts of a system from top to bottom, and what passes from one layer to the next. */
export const LayersFigureSchema = Schema.TaggedStruct("Layers", {
  layers: Schema.Array(
    Schema.Struct({
      name: text,
      parts: Schema.Array(Schema.Struct({ text, mark })).check(
        ...between(1, 5)
      ),
      passes: Schema.optionalKey(text)
    })
  ).check(...between(2, 6))
}).check(
  Schema.makeFilter(
    ({ layers }) =>
      layers.at(-1)?.passes === undefined || {
        path: ["layers", layers.length - 1, "passes"],
        issue: "Nothing lies below the last layer, so it passes nothing on."
      }
  )
)

/** What a person sees, as a screenshot or as the lines a program prints. */
export const ViewsFigureSchema = Schema.TaggedStruct("Views", {
  arrange: Schema.Literals(["beside", "stacked"]),
  views: Schema.Array(
    Schema.Union([
      Schema.Struct({
        label: text,
        /** A PNG, JPEG or WebP file, relative to the input. The page embeds it. */
        image: text,
        alt: text
      }),
      Schema.Struct({
        label: text,
        lines: Schema.Array(Schema.Struct({ text: Schema.String, mark })).check(
          ...between(1, 14)
        )
      })
    ])
  ).check(...between(1, 3))
})

/** An outline of the thing itself, for a change that none of the other figures can show. */
export const DrawingFigureSchema = Schema.TaggedStruct("Drawing", {
  height: Schema.Int.check(
    Schema.isGreaterThanOrEqualTo(80),
    Schema.isLessThanOrEqualTo(400)
  ),
  frames: Schema.Array(
    Schema.Struct({ label: text, drawing: FigureDrawingSchema })
  ).check(...between(1, 3))
}).check(
  Schema.makeFilter(({ height, frames }) => {
    for (const [index, { drawing }] of frames.entries()) {
      const path = ["frames", index, "drawing"]
      if (drawing.notes !== undefined)
        return {
          path: [...path, "notes"],
          issue:
            "Leave out the numbered notes. Write a label on the thing itself, or a sentence in the caption."
        }
      if (drawing.labels?.some(({ y }) => y > height))
        return {
          path: [...path, "labels"],
          issue: "Keep the labels inside the drawing."
        }
    }
    return undefined
  })
)

export const ExplanationFigureSchema = Schema.Union([
  FitFigureSchema,
  StepsFigureSchema,
  TimelineFigureSchema,
  AmountsFigureSchema,
  LayersFigureSchema,
  ViewsFigureSchema,
  DrawingFigureSchema
])
export type ExplanationFigure = typeof ExplanationFigureSchema.Type

/* ---------- PAGE ---------- */

/** Added and deleted lines, by the kind of file. */
export const ChangedLinesSchema = Schema.Struct({
  core: lines,
  tests: lines,
  mechanical: lines
})
export type ChangedLines = typeof ChangedLinesSchema.Type

/** `Date.parse` reads 31 February as 3 March, so the date has to come back unchanged. */
const isDay = (value: string): boolean => {
  const time = Date.parse(`${value}T00:00:00Z`)
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
  )
}

const day = Schema.String.check(
  Schema.makeFilter(
    (value) => isDay(value) || "Write a real date as YYYY-MM-DD."
  )
)

export const PullRequestSourceSchema = Schema.TaggedStruct("PullRequest", {
  repo: text,
  number: Schema.Int.check(Schema.isGreaterThan(0)),
  url: Schema.String.check(
    Schema.isPattern(/^https:\/\/\S+$/u, {
      message: "Give the https address of the pull request."
    })
  ),
  state: Schema.Literals(["open", "merged", "closed"]),
  date: day,
  changed: ChangedLinesSchema
})

export const BranchSourceSchema = Schema.TaggedStruct("Branch", {
  branch: text,
  base: text,
  date: day,
  changed: ChangedLinesSchema
})

export const ChangeSourceSchema = Schema.Union([
  PullRequestSourceSchema,
  BranchSourceSchema
])
export type ChangeSource = typeof ChangeSourceSchema.Type

export const ExplanationSchema = Schema.Struct({
  /** Names the subject. */
  title: words("Write a title that names the subject."),
  /** The answer in one or two sentences. */
  lead: words("Write the lead. It gives the answer in one or two sentences."),
  source: ChangeSourceSchema,
  sections: Schema.NonEmptyArray(
    Schema.Struct({
      heading: text,
      text,
      figure: Schema.optionalKey(ExplanationFigureSchema),
      /** Says what the marks mean and where the facts come from. */
      caption: Schema.optionalKey(text)
    })
      .check(
        Schema.makeFilter(
          ({ figure, caption }) =>
            caption === undefined ||
            figure !== undefined || {
              path: ["caption"],
              issue:
                "A caption needs a figure. Move the sentence into the text."
            }
        )
      )
      .annotateKey({
        messageMissingKey:
          "Write at least one section. Give it a heading, a text and a figure."
      })
  ).check(
    Schema.makeFilter(
      (sections) =>
        sections.some(({ figure }) => figure !== undefined) ||
        "Give at least one section a figure."
    )
  ),
  limits: Schema.Array(Schema.Struct({ claim: text, text })).check(
    Schema.isMinLength(1, {
      message:
        "Write one to three limits. Each has a claim, and a text that says what the change doesn't do."
    }),
    Schema.isMaxLength(3)
  ),
  /** What has been observed so far, and what is only expected. */
  evidence: Schema.optionalKey(text)
})
export type Explanation = typeof ExplanationSchema.Type

export const ExplanationInputSchema = Schema.Struct({
  explanation: ExplanationSchema
})
export type ExplanationInput = typeof ExplanationInputSchema.Type

const decode = Schema.decodeUnknownEffect(ExplanationInputSchema, {
  onExcessProperty: "error",
  errors: "all"
})

export const decodeExplanation = (
  input: unknown
): Effect.Effect<Explanation, SpecDecodeError> =>
  decode(input).pipe(
    Effect.mapBoth({
      onSuccess: ({ explanation }) => explanation,
      onFailure: ({ message }) => new SpecDecodeError({ message })
    })
  )
