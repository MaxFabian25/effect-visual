import { Match } from "effect"
import type { Html } from "effect/ui/html"
import { textParts } from "../core/explanation.js"
import {
  describeAmounts,
  describeFit,
  describeLayers,
  describeSteps,
  describeTimeline,
  fits,
  fitVersions,
  isSkipped,
  layersNamesWidth,
  layoutAmounts,
  layoutTimeline,
  stepsStack,
  stopLine
} from "../core/explanationFigures.js"
import type {
  AmountsFigure,
  DrawingFigure,
  FitFigure,
  LayersFigure,
  PlacedLine,
  PlacedText,
  StepsFigure,
  TimelineFigure,
  TimelineSpan,
  ViewsFigure
} from "../core/explanationFigures.js"
import type { ExplanationFigure } from "../schema/explanation.js"
import { renderDrawing } from "./FigureView.js"

/** Text with its backticked parts in Geist Mono. */
export const richText = <M>(h: Html.H<M>, text: string) =>
  textParts(text).map((part) => (part.code ? h.code(part.text) : part.text))

/** `check --browser` reports two labels of one figure that overlap, and a label that a rule crosses. */
const LABEL = { "data-ev-label": "" }
/** A label that may stand on a rule. Its background breaks the rule behind it. */
const OVER = { ...LABEL, "data-ev-over": "" }
const RULE = { "data-ev-rule": "" }

const percent = (value: number) => `${String(Number(value.toFixed(3)))}%`

const picture = <M>(h: Html.H<M>, description: string) =>
  h.div.attrs({ role: "img", "aria-label": description })

/* ---------- FIT ---------- */

/** Each edge stands in the first 51 px of a half. Below it, the edge goes straight down as far as the text needs. */
const EDGES = [
  "V13 H18 A8 8 0 0 1 18 29 H7 V51",
  "V31 L24 36 V46 L7 51",
  "V22 H24 V38 H7 V51"
]

const halfShape = <M>(h: Html.H<M>, side: "left" | "right", edge: string) => {
  const hidden = { "aria-hidden": "true" } as const
  const box = (x: string, inset: string) =>
    h.svg.attrs({ ...hidden, x, width: "100%", height: "100%" }).children(
      h.rect.attrs({
        x: inset,
        y: ".5",
        width: "100%",
        rx: "8"
      })
    )
  const cut = (end: number) => {
    const middle = String((end + 7) / 2)
    const down = { y1: "51", y2: "100%" }
    return [
      h.path
        .class("f")
        .attrs({ d: `M${String(end)} .5 H7 ${edge} H${String(end)} Z` }),
      h.line.class("f").attrs({
        ...down,
        x1: middle,
        x2: middle,
        "stroke-width": String(Math.abs(end - 7))
      }),
      h.path.class("s").attrs({ d: `M${String(end)} .5 H7 ${edge}` }),
      h.line.class("s").attrs({ ...down, x1: "7", x2: "7" }),
      h.svg
        .class("edge")
        .attrs({ ...hidden, y: "100%" })
        .children(h.path.class("s").attrs({ d: `M7 -1 V-.5 H${String(end)}` }))
    ] as const
  }
  return h.svg
    .class("shape")
    .attrs(hidden)
    .children(
      ...(side === "left"
        ? [
            box("-29", "29.5"),
            h.svg
              .class("edge")
              .attrs({ ...hidden, x: "100%" })
              .children(
                h.g.attr("transform", "translate(-27)").children(...cut(-3))
              )
          ]
        : [box("27", "-27.5"), ...cut(28)])
    )
}

const VERDICTS = {
  good: { text: "fits", d: "M2 7.5l3.5 3.5L12 3.5" },
  bad: { text: "doesn’t fit", d: "M3 3l8 8M11 3l-8 8" }
}

const renderFit = <M>(h: Html.H<M>, figure: FitFigure) => {
  const versions = fitVersions(figure)
  const half = (
    side: "left" | "right",
    { name, version }: FitFigure["states"][number]["left"]
  ) =>
    h.span.class("half", side, version === figure.newest && "new").children(
      halfShape(h, side, EDGES[versions.indexOf(version)] ?? ""),
      h.span
        .class("part")
        .attrs(LABEL)
        .children(h.span.children(...richText(h, name)), " ", h.code(version))
    )
  return picture(h, describeFit(figure))
    .class("states")
    .children(
      h.div
        .class("state", "head")
        .children(
          h.div
            .class("piece")
            .children(
              h.span.attrs(LABEL).children(...richText(h, figure.left)),
              h.span.attrs(LABEL).children(...richText(h, figure.right))
            )
        ),
      ...figure.states.map((state) => {
        const fit = fits(state)
        const verdict = VERDICTS[fit ? "good" : "bad"]
        return h.div.class("state").children(
          h.div.class("when").children(
            h.span
              .class(/^\d/u.test(state.when) && "code")
              .attrs(LABEL)
              .children(...richText(h, state.when)),
            h.span
              .class("second")
              .attrs(LABEL)
              .children(...richText(h, state.note))
          ),
          h.div
            .class("piece", !fit && "apart")
            .children(half("left", state.left), half("right", state.right)),
          h.div
            .class("verdict", fit ? "good" : "bad")
            .children(
              h.svg
                .attrs({ viewBox: "0 0 14 14", "aria-hidden": "true" })
                .children(h.path.attr("d", verdict.d)),
              h.span.attrs(LABEL).children(verdict.text)
            )
        )
      })
    )
}

/* ---------- STEPS ---------- */

const renderSteps = <M>(h: Html.H<M>, figure: StepsFigure) =>
  picture(h, describeSteps(figure))
    .class(stepsStack(figure) && "stack")
    .children(
      ...figure.rows.map((row) => {
        const stop = stopLine(row)
        const steps = row.steps.map(({ text, mark }, index) =>
          h.div
            .class(
              "step",
              mark && "new",
              isSkipped(row, index) && "skipped",
              index === 0 && "first",
              index === row.steps.length - 1 && "last"
            )
            .style({ "--column": String(index + 1) })
            .attrs(LABEL)
            .children(h.span.children(...richText(h, text)))
        )
        const line =
          stop &&
          h.div
            .class("stop", stop.side)
            .style({ "--at": percent(stop.at) })
            .children(
              h.i.attrs(RULE),
              h.span.attrs(LABEL).children(...richText(h, stop.text))
            )
        const reached = row.stop?.after ?? steps.length
        return h.div.class("panel").children(
          h.h3.attrs(LABEL).children(...richText(h, row.label)),
          h.div
            .class("steps")
            .style({ "--columns": String(steps.length) })
            .children(...steps.slice(0, reached), line, ...steps.slice(reached))
        )
      })
    )

/* ---------- TIMELINE AND AMOUNTS ---------- */

/** The label of a line, above the plot and on the side where it has room. */
const lineLabel = <M>(h: Html.H<M>, { at, side, text }: PlacedLine) =>
  h.div
    .class("over", side)
    .style({ "--share": String(at / 100) })
    .children(h.span.attrs(LABEL).children(...richText(h, text)))

const line = <M>(h: Html.H<M>, { at }: PlacedLine) =>
  h.div.class("line").children(h.i.attrs(RULE).style({ "--at": percent(at) }))

/** A measured value centred on its place, and moved in from the edge when it would stick out. */
const centred = <M>(h: Html.H<M>, { at, text }: PlacedText) =>
  h.code
    .class("centred")
    .attrs(OVER)
    .style({ "--at": percent(at), "--chars": String(text.length) })
    .children(text)

/** On a phone, a name stands above its lane, where the line passes. */
const name = <M>(h: Html.H<M>, text: string, note?: string) =>
  h.div.class("name").children(
    h.span.attrs(OVER).children(...richText(h, text)),
    note !== undefined &&
      h.span
        .class("second")
        .attrs(OVER)
        .children(...richText(h, note))
  )

const renderSpan = <M>(h: Html.H<M>, span: TimelineSpan) => {
  const { label } = span
  const text = h.span
    .class("text")
    .attrs(LABEL)
    .children(...richText(h, span.text))
  const bar = h.div
    .class(
      "span",
      span.mark && "new",
      span.opens && "opens",
      span.opens && !span.mark && label.at === span.from && "flush",
      span.runsOn && "runs-on",
      span.meetsNext && "meets-next"
    )
    .style({
      "--from": percent(span.from),
      "--to": percent(span.to),
      "--label": percent(((label.at - span.from) / (span.to - span.from)) * 100)
    })
  if (label.place === "inside") return [bar.children(text)]
  return label.place === "under"
    ? [bar]
    : [
        bar,
        h.div
          .class("beside", label.side)
          .style({ "--at": percent(label.at) })
          .children(text)
      ]
}

/** The labels that have no room in their lane or beside a span stand below it. */
const labelsUnder = <M>(h: Html.H<M>, spans: ReadonlyArray<TimelineSpan>) => {
  const labels = spans.flatMap(({ label, text }) =>
    label.place === "under"
      ? [
          h.span
            .attrs(OVER)
            .style({
              "--at": percent(label.at),
              "--wide": `${String(label.width.page)}px`,
              "--narrow": `${String(label.width.phone)}px`
            })
            .children(...richText(h, text))
        ]
      : []
  )
  return labels.length > 0 && h.div.class("under").children(...labels)
}

const renderTimeline = <M>(h: Html.H<M>, figure: TimelineFigure) => {
  const { names, ticks, moment, panels } = layoutTimeline(figure)
  return picture(h, describeTimeline(figure)).children(
    ...panels.map(({ label, lanes, gap }) =>
      h.div.class("panel").children(
        h.h3.attrs(LABEL).children(...richText(h, label)),
        h.div
          .class("plot")
          .style({ "--column": `${String(names)}px` })
          .children(
            moment && lineLabel(h, moment),
            h.div.class("rows").children(
              ticks.length > 0 &&
                h.div
                  .class("ticks")
                  .children(
                    ...ticks.flatMap(({ at, text }) => [
                      text !== undefined && centred(h, { at, text }),
                      h.i.style({ "--at": percent(at) })
                    ])
                  ),
              ...lanes.map(({ name: lane, spans }) =>
                h.div.class("row").children(
                  name(h, lane),
                  h.div.class("lane").children(
                    gap &&
                      h.i.class("zone").style({
                        "--from": percent(gap.from),
                        "--to": percent(gap.to)
                      }),
                    ...spans.flatMap((span) => renderSpan(h, span))
                  ),
                  labelsUnder(h, spans)
                )
              ),
              moment && line(h, moment)
            ),
            gap &&
              h.div
                .class("length")
                .children(
                  centred(h, { at: (gap.from + gap.to) / 2, text: gap.text })
                )
          )
      )
    )
  )
}

const renderAmounts = <M>(h: Html.H<M>, figure: AmountsFigure) => {
  const { names, keep, limit, rows } = layoutAmounts(figure)
  return picture(h, describeAmounts(figure))
    .class("plot", "amounts")
    .style({
      "--column": `${String(names)}px`,
      "--wide": `${String(keep.page)}px`,
      "--narrow": `${String(keep.phone)}px`
    })
    .children(
      limit && lineLabel(h, limit),
      h.div.class("rows").children(
        ...rows.map((row) =>
          h.div.class("row").children(
            name(h, row.label, row.note),
            h.div.class("lane").children(
              row.width > 0 &&
                h.div
                  .class("bar", row.mark && "new")
                  .style({ "--to": percent(row.width) })
                  .children(
                    row.inside && h.code.attrs(LABEL).children(row.text)
                  ),
              !row.inside &&
                h.div
                  .class("beside", "right")
                  .style({ "--at": percent(row.width) })
                  .children(h.code.attrs(OVER).children(row.text))
            )
          )
        ),
        limit && line(h, limit)
      )
    )
}

/* ---------- LAYERS ---------- */

const renderLayers = <M>(h: Html.H<M>, figure: LayersFigure) =>
  picture(h, describeLayers(figure))
    .class("layers")
    .style({ "--column": `${String(layersNamesWidth(figure))}px` })
    .children(
      ...figure.layers.flatMap(({ name: layer, parts, passes }) => [
        h.div.class("layer").children(
          h.span.attrs(LABEL).children(...richText(h, layer)),
          h.div.class("parts").children(
            ...parts.map(({ text, mark }) =>
              h.span
                .class("part", mark && "new")
                .attrs(LABEL)
                .children(...richText(h, text))
            )
          )
        ),
        passes !== undefined &&
          h.div
            .class("passes")
            .children(h.span.attrs(LABEL).children(...richText(h, passes)))
      ])
    )

/* ---------- VIEWS ---------- */

const renderViews = <M>(h: Html.H<M>, { arrange, views }: ViewsFigure) =>
  h.div
    .class("views", arrange === "beside" && "side")
    .style({ "--columns": String(views.length) })
    .children(
      ...views.map((view) =>
        h.div.class("view").children(
          h.h3.attrs(LABEL).children(...richText(h, view.label)),
          "image" in view
            ? h.img.attrs({ src: view.image, alt: view.alt })
            : h.div.class("output").children(
                ...view.lines.map(({ text, mark }) =>
                  h.div
                    .class(mark && "new")
                    .attrs(LABEL)
                    // An empty line keeps its height.
                    .children(text === "" ? "\u00a0" : text)
                )
              )
        )
      )
    )

/* ---------- DRAWING ---------- */

const renderDrawings = <M>(h: Html.H<M>, { height, frames }: DrawingFigure) =>
  h.div
    .class("drawings", `of-${String(frames.length)}`)
    .children(
      ...frames.map(({ label, drawing }) =>
        h.div
          .class("drawing")
          .children(
            h.h3.attrs(LABEL).children(...richText(h, label)),
            renderDrawing(h, drawing, height, true)
          )
      )
    )

export const renderExplanationFigure = <M>(
  h: Html.H<M>,
  figure: ExplanationFigure
) =>
  Match.value(figure).pipe(
    Match.tagsExhaustive({
      Fit: (figure) => renderFit(h, figure),
      Steps: (figure) => renderSteps(h, figure),
      Timeline: (figure) => renderTimeline(h, figure),
      Amounts: (figure) => renderAmounts(h, figure),
      Layers: (figure) => renderLayers(h, figure),
      Views: (figure) => renderViews(h, figure),
      Drawing: (figure) => renderDrawings(h, figure)
    })
  )
