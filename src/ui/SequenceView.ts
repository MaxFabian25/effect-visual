import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { SequenceBlockSchema } from "../schema/blocks.js"
import type { SequenceStep } from "../schema/blocks.js"
import { toneColors } from "./helpers.js"

const Message = UiSchema.TaggedEnum({
  Trace: { index: Schema.NullOr(Schema.Int) }
})

const lane = (index: number, count: number) =>
  `${String(((index + 0.5) * 100) / count)}%`

const messageArrow = (
  h: Html.H<typeof Message.Type>,
  step: SequenceStep,
  from: number,
  to: number,
  route: string,
  count: number,
  index: number,
  active: boolean
) => {
  const x = lane(from, count)
  const target = lane(to, count)
  const color = step.tone
    ? toneColors(step.tone).text
    : active
      ? "var(--ev-accent-text)"
      : "var(--ev-fg)"
  const head = h.id("head", index)
  const open = step.kind === "async" || step.kind === "return"
  const arrow = {
    stroke: color,
    "stroke-width": "1.5",
    "marker-end": `url(#${head})`
  }
  return h.svg
    .attrs({ role: "img", "aria-label": route, width: "100%", height: "100%" })
    .children(
      h.defs.children(
        h.marker
          .attrs({
            id: head,
            markerWidth: "8",
            markerHeight: "8",
            refX: "7",
            refY: "4",
            orient: "auto"
          })
          .children(
            h.path.attrs({
              d: open ? "M1 1L7 4L1 7" : "M1 1L7 4L1 7Z",
              fill: open ? "none" : color,
              stroke: color
            })
          )
      ),
      ...Array.from({ length: count }, (_, i) =>
        h.line.attrs({
          x1: lane(i, count),
          x2: lane(i, count),
          y2: "100%",
          stroke: "var(--ev-border-strong)",
          "stroke-dasharray": "4 4"
        })
      ),
      step.kind === "note"
        ? h.g.children(
            h.line.attrs({
              x1: x,
              x2: target,
              y1: "50%",
              y2: "50%",
              stroke: color
            }),
            h.circle.attrs({ cx: x, cy: "50%", r: "3", fill: color }),
            h.circle.attrs({ cx: target, cy: "50%", r: "3", fill: color })
          )
        : step.kind === "self" || from === to
          ? h.path.attrs({
              ...arrow,
              d: "M0 -10H24V10H0",
              fill: "none",
              style: `transform:translate(${x},50%) scaleX(${from >= count / 2 ? "-1" : "1"})`
            })
          : h.line.attrs({
              ...arrow,
              x1: x,
              x2: target,
              y1: "50%",
              y2: "50%",
              ...(step.kind === "return" ? { "stroke-dasharray": "5 4" } : {})
            })
    )
}

export const SequenceView = Html.component({
  name: "SequenceView",
  props: Schema.Struct({ block: SequenceBlockSchema }),
  model: Schema.Struct({ current: Schema.NullOr(Schema.Int) }),
  message: Message
}).make({
  init: () => ({ current: null }),
  update: { Trace: ($, { index }) => $.evolve({ current: index }) },
  view: (h, { current }) => {
    const { block } = h.props
    const { actors, steps } = block
    const count = Math.max(1, actors.length)
    const lanes = new Map(
      actors.map(({ id, label }, index) => [id, { label, index }])
    )
    return h.section.class("ev-panel").children(
      h.h2.class("ev-title").children(block.title),
      block.subtitle !== undefined &&
        h.p.class("ev-sub").children(block.subtitle),
      h.div
        .class("ev-sequence")
        .attrs({
          role: "group",
          "aria-label": block.ariaLabel
        })
        .children(
          h.div
            .class("ev-actors")
            .children(
              ...actors.map((actor) =>
                h.div.children(
                  h.strong.attr("data-ev-first-read", "").children(actor.label),
                  actor.sub !== undefined &&
                    h.span.attr("data-ev-first-read", "").children(actor.sub)
                )
              )
            ),
          ...steps.map((step, index) => {
            const from = lanes.get(step.from)
            const to = lanes.get(step.to)
            const source = from?.label ?? step.from
            const target = to?.label ?? step.to
            const kind = step.kind ?? "sync"
            const route =
              step.from === step.to
                ? `${source} · ${kind}`
                : `${source} ${kind === "note" ? "+" : "→"} ${target} · ${kind}`
            const label = `${String(index + 1)}. ${step.label}`
            const active = index === current
            return h.button
              .class("ev-message")
              .attrs({
                type: "button",
                "aria-label": label,
                "aria-pressed": active ? "true" : "false",
                "aria-describedby": h.id("message", index)
              })
              .on("click", Message.Trace({ index: active ? null : index }))
              .children(
                h.span
                  .class("ev-lanes")
                  .children(
                    from !== undefined &&
                      to !== undefined &&
                      messageArrow(
                        h,
                        step,
                        from.index,
                        to.index,
                        route,
                        count,
                        index,
                        active
                      )
                  ),
                h.span
                  .class("ev-message-body")
                  .children(
                    h.strong.attr("data-ev-first-read", "").children(label),
                    h.span
                      .id(h.id("message", index))
                      .children(
                        h.span
                          .class("ev-route")
                          .attr("data-ev-first-read", "")
                          .children(route),
                        step.detail !== undefined &&
                          h.span
                            .attr("data-ev-first-read", "")
                            .children(step.detail)
                      )
                  )
              )
          })
        ),
      steps.length > 1 &&
        h.div.class("ev-toolbar-group ev-sequence-nav").children(
          h.button
            .class("ev-action")
            .attr("type", "button")
            .disabled(current === null || current === 0)
            .on("click", Message.Trace({ index: (current ?? 1) - 1 }))
            .children("Prev"),
          h.button
            .class("ev-action")
            .attr("type", "button")
            .disabled(current === steps.length - 1)
            .on("click", Message.Trace({ index: (current ?? -1) + 1 }))
            .children("Next"),
          h.button
            .class("ev-action")
            .attr("type", "button")
            .disabled(current === null)
            .on("click", Message.Trace({ index: null }))
            .children("Reset"),
          h.span
            .attr("role", "status")
            .children(
              current !== null &&
                `Step ${String(current + 1)} of ${String(steps.length)}: ${steps[current]?.label ?? ""}`
            )
        )
    )
  }
})
