import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { SequenceBlockSchema } from "../schema/blocks.js"
import type { SequenceStep } from "../schema/blocks.js"
import { toneColors } from "./helpers.js"

const SequencePropsSchema = Schema.Struct({
  block: SequenceBlockSchema
})

const SequenceModelSchema = Schema.Struct({
  currentStep: Schema.Finite,
  showAll: Schema.Boolean
})

const SequenceMessage = UiSchema.TaggedEnum({
  Prev: {},
  Next: {},
  ToggleAll: {},
  Reset: {},
  SelectStep: { index: Schema.Finite }
})

const clampIndex = (index: number, count: number): number => {
  if (count <= 0) return 0
  return Math.max(0, Math.min(count - 1, index))
}

const arrowPolygon = (
  tipX: number,
  tipY: number,
  direction: 1 | -1
): string => {
  const backX = tipX - direction * 9
  return `${String(tipX)},${String(tipY)} ${String(backX)},${String(tipY - 4.5)} ${String(backX)},${String(tipY + 4.5)}`
}

const openArrowPath = (
  tipX: number,
  tipY: number,
  direction: 1 | -1
): string => {
  const backX = tipX - direction * 9
  return `M ${String(backX)} ${String(tipY - 4.5)} L ${String(tipX)} ${String(tipY)} L ${String(backX)} ${String(tipY + 4.5)}`
}

const estimateLabelWidth = (text: string): number =>
  Math.max(44, text.length * 7.2 + 16)

const stepKindLabel = (kind: SequenceStep["kind"]): string => kind ?? "sync"

const SequenceDef = Html.component({
  name: "SequenceView",
  props: SequencePropsSchema,
  model: SequenceModelSchema,
  message: SequenceMessage
})

export const SequenceView = SequenceDef.make({
  init: () => ({
    currentStep: 0,
    showAll: false
  }),
  update: {
    Prev: ($) => {
      const nextIndex = clampIndex(
        $.model.currentStep - 1,
        $.props.block.steps.length
      )
      return $.evolve({ currentStep: nextIndex, showAll: false })
    },
    Next: ($) => {
      const nextIndex = clampIndex(
        $.model.currentStep + 1,
        $.props.block.steps.length
      )
      return $.evolve({ currentStep: nextIndex, showAll: false })
    },
    ToggleAll: ($) => $.evolve({ showAll: (prev) => !prev }),
    Reset: ($) => $.evolve({ currentStep: 0, showAll: false }),
    SelectStep: ($, { index }) =>
      $.evolve({
        currentStep: clampIndex(index, $.props.block.steps.length)
      })
  },
  view: (h, model) => {
    const { block } = h.props
    const steps = block.steps
    const totalSteps = steps.length
    const activeIdx = clampIndex(model.currentStep, totalSteps)
    const activeStep = steps[activeIdx]

    const actorCount = Math.max(1, block.actors.length)
    const padX = 24
    const colW = Math.max(140, Math.floor(570 / actorCount))
    const width = Math.max(520, padX * 2 + colW * actorCount)
    const actorY = 16
    const actorH = 46
    const actorBoxW = Math.min(136, colW - 18)
    const rowStart = actorY + actorH + 28
    const rowH = 56
    const height = rowStart + Math.max(1, totalSteps) * rowH + 24

    const actorX = new Map<string, number>()
    const actorLabel = new Map<string, string>()
    block.actors.forEach((actor, idx) => {
      const cx = padX + colW * idx + colW / 2
      actorX.set(actor.id, cx)
      actorLabel.set(actor.id, actor.label)
    })

    const visibleSteps = model.showAll
      ? steps
      : steps.slice(0, totalSteps === 0 ? 0 : activeIdx + 1)

    return h.section.class("ev-panel").children(
      h.div
        .class("ev-panel-head")
        .children(
          h.div.children(
            h.h2.class("ev-title").children(block.title),
            block.subtitle !== undefined &&
              h.p.class("ev-sub").children(block.subtitle)
          )
        ),
      h.div.class("ev-toolbar").children(
        h.div.class("ev-toolbar-group").children(
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(totalSteps === 0 || (!model.showAll && activeIdx <= 0))
            .on("click", SequenceMessage.Prev())
            .children("Prev"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(
              totalSteps === 0 ||
                (!model.showAll && activeIdx >= totalSteps - 1)
            )
            .on("click", SequenceMessage.Next())
            .children("Next"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .attr("aria-pressed", model.showAll ? "true" : "false")
            .on("click", SequenceMessage.ToggleAll())
            .children(model.showAll ? "Scrub mode" : "Show all"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(totalSteps === 0 || (activeIdx === 0 && !model.showAll))
            .on("click", SequenceMessage.Reset())
            .children("Reset")
        ),
        h.div
          .class("ev-toolbar-group")
          .children(
            h.span
              .class("ev-badge", "ev-badge-accent")
              .children(
                totalSteps === 0
                  ? "Step 0 / 0"
                  : `Step ${String(activeIdx + 1)} / ${String(totalSteps)}`
              )
          )
      ),
      h.div.class("ev-canvas").children(
        h.svg
          .attrs({
            width: String(width),
            height: String(height),
            viewBox: `0 0 ${String(width)} ${String(height)}`,
            role: "img",
            "aria-label": block.ariaLabel
          })
          .children(
            ...block.actors.map((actor) => {
              const cx = actorX.get(actor.id) ?? padX + colW / 2
              return h.g.children(
                h.line.attrs({
                  x1: String(cx),
                  y1: String(actorY + actorH),
                  x2: String(cx),
                  y2: String(height - 14),
                  stroke: "var(--ev-hairline)",
                  "stroke-width": "1.5",
                  "stroke-dasharray": "4 4"
                }),
                h.rect.attrs({
                  x: String(cx - actorBoxW / 2),
                  y: String(actorY),
                  width: String(actorBoxW),
                  height: String(actorH),
                  rx: "8",
                  fill: "var(--ev-raised)",
                  stroke: "var(--ev-border-strong)",
                  "stroke-width": "1.25"
                }),
                h.svgText
                  .attrs({
                    x: String(cx),
                    y: String(
                      actor.sub !== undefined ? actorY + 20 : actorY + 28
                    ),
                    "text-anchor": "middle",
                    "font-size": "13",
                    "font-weight": "600",
                    fill: "var(--ev-fg)"
                  })
                  .children(actor.label),
                actor.sub !== undefined &&
                  h.svgText
                    .attrs({
                      x: String(cx),
                      y: String(actorY + 37),
                      "text-anchor": "middle",
                      "font-size": "12",
                      fill: "var(--ev-fg-muted)"
                    })
                    .children(actor.sub)
              )
            }),
            totalSteps > 0 &&
              h.rect.attrs({
                x: "10",
                y: String(rowStart + activeIdx * rowH - 22),
                width: String(width - 20),
                height: String(rowH - 8),
                rx: "6",
                fill: "var(--ev-accent-tint)",
                stroke: "var(--ev-accent)",
                "stroke-width": "1"
              }),
            ...visibleSteps.map((step, idx) => {
              const y = rowStart + idx * rowH + 6
              const fromX = actorX.get(step.from) ?? padX + colW / 2
              const toX = actorX.get(step.to) ?? fromX
              const kind = step.kind ?? "sync"
              const isActive = idx === activeIdx
              const palette =
                step.tone !== undefined
                  ? toneColors(step.tone)
                  : isActive
                    ? toneColors("accent")
                    : toneColors("default")
              const strokeColor =
                step.tone !== undefined || isActive
                  ? palette.stroke
                  : "var(--ev-fg)"
              const textColor =
                step.tone !== undefined || isActive
                  ? palette.text
                  : "var(--ev-fg)"
              const labelW = estimateLabelWidth(step.label)

              if (kind === "note") {
                const leftX = Math.min(fromX, toX)
                const rightX = Math.max(fromX, toX)
                const boxW = Math.max(labelW + 18, rightX - leftX + 24)
                const boxX = (leftX + rightX) / 2 - boxW / 2
                return h.g
                  .attr("style", "cursor: pointer")
                  .on("click", SequenceMessage.SelectStep({ index: idx }))
                  .children(
                    h.svgText
                      .attrs({
                        x: "22",
                        y: String(y + 4),
                        "text-anchor": "middle",
                        "font-size": "12",
                        fill: "var(--ev-fg-muted)"
                      })
                      .children(String(idx + 1)),
                    h.rect.attrs({
                      x: String(boxX),
                      y: String(y - 16),
                      width: String(boxW),
                      height: "30",
                      rx: "6",
                      fill: palette.fill,
                      stroke: palette.stroke,
                      "stroke-width": isActive ? "1.5" : "1"
                    }),
                    h.svgText
                      .attrs({
                        x: String((leftX + rightX) / 2),
                        y: String(y + 3),
                        "text-anchor": "middle",
                        "font-size": "12",
                        "font-weight": isActive ? "600" : "500",
                        fill: textColor
                      })
                      .children(step.label)
                  )
              }

              if (kind === "self" || fromX === toX) {
                const loopW = 42
                const loopH = 22
                const loopPath = `M ${String(fromX)} ${String(y - 8)} L ${String(fromX + loopW)} ${String(y - 8)} L ${String(fromX + loopW)} ${String(y + loopH - 8)} L ${String(fromX + 4)} ${String(y + loopH - 8)}`
                return h.g
                  .attr("style", "cursor: pointer")
                  .on("click", SequenceMessage.SelectStep({ index: idx }))
                  .children(
                    h.svgText
                      .attrs({
                        x: "22",
                        y: String(y + 4),
                        "text-anchor": "middle",
                        "font-size": "12",
                        fill: "var(--ev-fg-muted)"
                      })
                      .children(String(idx + 1)),
                    h.path.attrs({
                      d: loopPath,
                      fill: "none",
                      stroke: strokeColor,
                      "stroke-width": isActive ? "2" : "1.5"
                    }),
                    h.polygon.attrs({
                      points: arrowPolygon(fromX + 2, y + loopH - 8, -1),
                      fill: strokeColor
                    }),
                    h.svgText
                      .attrs({
                        x: String(fromX + loopW + 8),
                        y: String(y + 5),
                        "text-anchor": "start",
                        "font-size": "12",
                        "font-weight": isActive ? "600" : "500",
                        fill: textColor
                      })
                      .children(step.label)
                  )
              }

              const direction: 1 | -1 = toX >= fromX ? 1 : -1
              const lineEndX = toX - direction * 4
              const midX = (fromX + toX) / 2
              const isDashed = kind === "return"
              const isOpenHead = kind === "async" || kind === "return"

              return h.g
                .attr("style", "cursor: pointer")
                .on("click", SequenceMessage.SelectStep({ index: idx }))
                .children(
                  h.svgText
                    .attrs({
                      x: "22",
                      y: String(y + 4),
                      "text-anchor": "middle",
                      "font-size": "12",
                      fill: "var(--ev-fg-muted)"
                    })
                    .children(String(idx + 1)),
                  h.line.attrs({
                    x1: String(fromX),
                    y1: String(y),
                    x2: String(lineEndX),
                    y2: String(y),
                    stroke: strokeColor,
                    "stroke-width": isActive ? "2" : "1.5",
                    ...(isDashed ? { "stroke-dasharray": "5 4" } : {})
                  }),
                  isOpenHead
                    ? h.path.attrs({
                        d: openArrowPath(toX, y, direction),
                        fill: "none",
                        stroke: strokeColor,
                        "stroke-width": isActive ? "2" : "1.5",
                        "stroke-linecap": "round",
                        "stroke-linejoin": "round"
                      })
                    : h.polygon.attrs({
                        points: arrowPolygon(toX, y, direction),
                        fill: strokeColor
                      }),
                  h.rect.attrs({
                    x: String(midX - labelW / 2),
                    y: String(y - 23),
                    width: String(labelW),
                    height: "18",
                    rx: "4",
                    fill: isActive
                      ? "var(--ev-accent-tint)"
                      : "var(--ev-code-bg)"
                  }),
                  h.svgText
                    .attrs({
                      x: String(midX),
                      y: String(y - 10),
                      "text-anchor": "middle",
                      "font-size": "12",
                      "font-weight": isActive ? "600" : "500",
                      fill: textColor
                    })
                    .children(step.label)
                )
            })
          )
      ),
      activeStep !== undefined &&
        h.div
          .class("ev-inspector")
          .children(
            h.div.children(
              h.strong(activeStep.label),
              " ",
              h.span
                .class("ev-mono")
                .children(
                  `(${actorLabel.get(activeStep.from) ?? activeStep.from} → ${actorLabel.get(activeStep.to) ?? activeStep.to})`
                ),
              activeStep.detail !== undefined && ` — ${activeStep.detail}`
            ),
            h.span
              .class(
                "ev-badge",
                activeStep.tone !== undefined &&
                  activeStep.tone !== "default" &&
                  `ev-badge-${activeStep.tone}`
              )
              .children(stepKindLabel(activeStep.kind))
          )
    )
  }
})
