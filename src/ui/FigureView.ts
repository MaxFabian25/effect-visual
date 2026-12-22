import type { Html } from "effect/ui/html"
import type {
  FigureBlock,
  FigureDrawing,
  FigurePaint
} from "../schema/figure.js"

const colors: Record<FigurePaint, string> = {
  ink: "var(--ev-fg)",
  muted: "var(--ev-fg-muted)",
  accent: "var(--ev-accent-text)",
  ok: "var(--ev-success)",
  warn: "var(--ev-warn)",
  paper: "var(--ev-bg-standalone)",
  tint: "var(--ev-accent-tint)",
  none: "none"
}

const reading = { "data-ev-first-read": "" }

export const renderDrawing = <M>(
  h: Html.H<M>,
  art: FigureDrawing,
  height: number
) =>
  h.svg
    .attrs({
      ...reading,
      role: "img",
      "aria-label": art.alt,
      viewBox: `0 0 320 ${String(height)}`,
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    })
    .children(
      ...art.paths.map((path) =>
        h.path.attrs({
          d: path.d,
          stroke: colors[path.stroke ?? "ink"],
          fill: colors[path.fill ?? "none"],
          "stroke-width": String(path.width ?? 1.5),
          ...(path.dash ? { "stroke-dasharray": "5 4" } : {})
        })
      ),
      ...(art.labels ?? []).map((label) =>
        h.svgText
          .attrs({
            ...reading,
            x: String(label.x),
            y: String(label.y),
            "text-anchor": label.anchor ?? "start"
          })
          .children(label.text)
      ),
      ...(art.notes ?? []).map(({ x, y }, index) =>
        h.g.children(
          h.circle.attrs({
            cx: String(x),
            cy: String(y),
            r: "10",
            fill: colors.paper,
            stroke: colors.accent,
            "stroke-width": "1.5"
          }),
          h.svgText
            .attrs({
              ...reading,
              x: String(x),
              y: String(y + 5),
              "text-anchor": "middle"
            })
            .children(String(index + 1))
        )
      )
    )

export const renderFigure = <M>(h: Html.H<M>, block: FigureBlock) =>
  h.section.class("ev-panel").children(
    h.h2.class("ev-title").attrs(reading).children(block.title),
    block.subtitle !== undefined &&
      h.p.class("ev-sub").attrs(reading).children(block.subtitle),
    h.div.class("ev-frames", `ev-frames-${block.layout}`).children(
      ...block.frames.map(({ label, caption, equation, drawing }, index) => {
        const notes = drawing?.notes
        return h.figure
          .attr("data-ev-frame", String(index))
          .children(
            drawing !== undefined && renderDrawing(h, drawing, block.height),
            h.figcaption.children(
              h.h3.attrs(reading).children(label),
              equation !== undefined &&
                h.p.class("ev-equation").attrs(reading).children(equation),
              h.p.attrs(reading).children(caption),
              notes !== undefined &&
                notes.length > 0 &&
                h.ol.children(
                  ...notes.map((note) =>
                    h.li.children(
                      h.strong.attrs(reading).children(note.label),
                      " ",
                      h.span.attrs(reading).children(note.text)
                    )
                  )
                )
            )
          )
      })
    )
  )
