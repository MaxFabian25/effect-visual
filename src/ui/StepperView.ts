import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { StepperBlockSchema } from "../schema/blocks.js"
import { renderCallout } from "./helpers.js"
import { renderSyntaxTokens } from "./PanelView.js"

const StepperPropsSchema = Schema.Struct({
  block: StepperBlockSchema
})

const StepperModelSchema = Schema.Struct({
  activeIndex: Schema.Finite
})

const StepperMessage = UiSchema.TaggedEnum({
  Select: { index: Schema.Finite },
  Prev: {},
  Next: {},
  First: {},
  Last: {}
})

const clampStep = (index: number, count: number): number => {
  if (count <= 0) return 0
  return Math.max(0, Math.min(count - 1, index))
}

const StepperDef = Html.component({
  name: "StepperView",
  props: StepperPropsSchema,
  model: StepperModelSchema,
  message: StepperMessage
})

export const StepperView = StepperDef.make({
  init: () => ({
    activeIndex: 0
  }),
  update: {
    Select: ($, { index }) =>
      $.evolve({ activeIndex: clampStep(index, $.props.block.steps.length) }),
    Prev: ($) =>
      $.evolve({
        activeIndex: clampStep(
          $.model.activeIndex - 1,
          $.props.block.steps.length
        )
      }),
    Next: ($) =>
      $.evolve({
        activeIndex: clampStep(
          $.model.activeIndex + 1,
          $.props.block.steps.length
        )
      }),
    First: ($) => $.evolve({ activeIndex: 0 }),
    Last: ($) =>
      $.evolve({
        activeIndex: clampStep(
          $.props.block.steps.length - 1,
          $.props.block.steps.length
        )
      })
  },
  view: (h, model) => {
    const { block } = h.props
    const steps = block.steps
    const total = steps.length
    const activeIdx = clampStep(model.activeIndex, total)
    const activeStep = steps[activeIdx]
    const panelId = h.id("stepper-panel")
    const activeTabId = h.id("stepper-tab", activeIdx)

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
        h.div
          .class("ev-seg")
          .attrs({
            role: "tablist",
            "aria-label": block.title
          })
          .children(
            ...steps.map((step, idx) => {
              const isSelected = idx === activeIdx
              return h.button
                .class("ev-tab")
                .attrs({
                  type: "button",
                  role: "tab",
                  id: h.id("stepper-tab", idx),
                  "aria-selected": isSelected ? "true" : "false",
                  "aria-controls": panelId,
                  tabindex: isSelected ? "0" : "-1"
                })
                .on("click", StepperMessage.Select({ index: idx }))
                .on(
                  "keydown",
                  ({ key }) => {
                    if (key === "ArrowLeft") return StepperMessage.Prev()
                    if (key === "ArrowRight") return StepperMessage.Next()
                    if (key === "Home") return StepperMessage.First()
                    if (key === "End") return StepperMessage.Last()
                    return undefined
                  },
                  { preventDefault: true }
                )
                .children(`${String(idx + 1)}. ${step.label}`)
            })
          ),
        h.div.class("ev-toolbar-group").children(
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(total === 0 || activeIdx <= 0)
            .on("click", StepperMessage.Prev())
            .children("Prev"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(total === 0 || activeIdx >= total - 1)
            .on("click", StepperMessage.Next())
            .children("Next")
        )
      ),
      h.div
        .class("ev-sr-only")
        .attr("aria-live", "polite")
        .children(
          activeStep !== undefined
            ? `Step ${String(activeIdx + 1)} of ${String(total)}: ${activeStep.label}`
            : ""
        ),
      activeStep !== undefined &&
        h.div
          .attrs({
            role: "tabpanel",
            id: panelId,
            "aria-labelledby": activeTabId
          })
          .children(
            h.p.children(activeStep.summary),
            activeStep.code !== undefined &&
              h.pre
                .class("ev-code")
                .children(
                  h.code.children(
                    ...renderSyntaxTokens(h, activeStep.code, activeStep.lang)
                  )
                ),
            renderCallout(h, activeStep.callout)
          )
    )
  }
})
