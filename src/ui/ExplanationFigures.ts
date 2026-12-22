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
const RULE = { "data-ev-rule": "" }

const percent = (value: number) => `${String(Number(value.toFixed(3)))}%`

const picture = <M>(h: Html.H<M>, description: string) =>
  h.div.attrs({ role: "img", "aria-label": description })

/* ---------- FIT ---------- */

const EDGES = [
  "V13 H18 A8 8 0 0 1 18 29 H7",
  "V31 L24 36 V46 L7 51",
  "V22 H24 V38 H7"
]

const halfShape = <M>(h: Html.H<M>, side: "left" | "right", edge: string) => {
  const hidden = { "aria-hidden": "true" } as const
  const box = (x: string, inset: string) =>
    h.svg.attrs({ ...hidden, x, width: "100%", height: "60" }).children(
      h.rect.attrs({
        x: inset,
        y: ".5",
        width: "100%",
        height: "59",
        rx: "8"
      })
    )
  const cut = (end: string) => [
    h.path.class("f").attrs({ d: `M${end} .5 H7 ${edge} V59.5 H${end} Z` }),
    h.path.class("s").attrs({ d: `M${end} .5 H7 ${edge} V59.5 H${end}` })
  ]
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
                h.g.attr("transform", "translate(-27)").children(...cut("-3"))
              )
          ]
        : [box("27", "-27.5"), ...cut("28")])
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
    .style({ "--at": percent(at) })
    .children(h.span.attrs(LABEL).children(...richText(h, text)))

const line = <M>(h: Html.H<M>, { at }: PlacedLine) =>
  h.div.class("line").children(h.i.attrs(RULE).style({ "--at": percent(at) }))

/** A measured value centred on its place, and moved in from the edge when it would stick out. */
const centred = <M>(h: Html.H<M>, { at, text }: PlacedText) =>
  h.code
    .class("centred")
    .attrs(LABEL)
    .style({ "--at": percent(at), "--chars": String(text.length) })
    .children(text)

const name = <M>(
  h: Html.H<M>,
  options: {
    readonly name: string
    readonly note?: string | undefined
    readonly line: PlacedLine | undefined
    readonly meetsLine: boolean
  }
) =>
  h.div
    .class("name", options.meetsLine && "beyond")
    .style(options.line ? { "--at": percent(options.line.at) } : {})
    .children(
      h.span.attrs(LABEL).children(...richText(h, options.name)),
      options.note !== undefined &&
        h.span
          .class("second")
          .attrs(LABEL)
          .children(...richText(h, options.note))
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
      span.runsOn && "runs-on",
      span.meetsNext && "meets-next"
    )
    .style({
      "--from": percent(span.from),
      "--to": percent(span.to),
      "--label": percent(label.at - span.from)
    })
  return label.inside
    ? [bar.children(text)]
    : [
        bar,
        h.div
          .class("beside", label.side)
          .style({ "--at": percent(label.at) })
          .children(text)
      ]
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
                    ...ticks.flatMap((tick) => [
                      centred(h, tick),
                      h.i.style({ "--at": percent(tick.at) })
                    ])
                  ),
              ...lanes.map(({ name: lane, nameMeetsLine, spans }) =>
                h.div.class("row").children(
                  name(h, {
                    name: lane,
                    line: moment,
                    meetsLine: nameMeetsLine
                  }),
                  h.div.class("lane").children(
                    gap &&
                      h.i.class("zone").style({
                        "--from": percent(gap.from),
                        "--to": percent(gap.to)
                      }),
                    ...spans.flatMap((span) => renderSpan(h, span))
                  )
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
    .style({ "--column": `${String(names)}px`, "--keep-chars": String(keep) })
    .children(
      limit && lineLabel(h, limit),
      h.div.class("rows").children(
        ...rows.map((row) =>
          h.div.class("row").children(
            name(h, {
              name: row.label,
              note: row.note,
              line: limit,
              meetsLine: row.nameMeetsLine
            }),
            h.div.class("lane").children(
              row.width > 0 &&
                h.div
                  .class("bar", row.mark && "new")
                  .style({ "--to": percent(row.width) })
                  .children(
                    row.place === "inside" &&
                      h.code.attrs(LABEL).children(row.text)
                  ),
              row.place !== "inside" &&
                h.div
                  .class("beside", "right")
                  .style({ "--at": percent(row.textAt) })
                  .children(h.code.attrs(LABEL).children(row.text))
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
            renderDrawing(h, drawing, height)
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
