import type { Html } from "effect/ui/html"
import type { ScatterBlock } from "../schema/analysis.js"
import { formatMeasurement } from "./helpers.js"

export const analysisHeading = <M>(
  h: Html.H<M>,
  block: Pick<ScatterBlock, "title" | "subtitle">,
  reset?: M
) =>
  h.div
    .class("ev-panel-head ev-trial-head")
    .children(
      h.div.children(
        h.h2.class("ev-title").children(block.title),
        block.subtitle !== undefined &&
          h.p.class("ev-sub").children(block.subtitle)
      ),
      reset !== undefined &&
        h.button
          .class("ev-action")
          .attr("type", "button")
          .on("click", reset)
          .children("Reset")
    )

export const scaleLabels = <M>(
  h: Html.H<M>,
  { min, max }: { readonly min: number; readonly max: number },
  unit?: string
) =>
  h.div
    .class("ev-scale-labels ev-mono")
    .children(
      h.span.children(formatMeasurement(min, unit)),
      min !== max && h.span.children(formatMeasurement(max, unit))
    )
