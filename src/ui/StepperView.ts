import * as Html from "effect/ui/html/Html"
import { Tabs } from "effect/ui/kit"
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
  Select: { index: Schema.Finite }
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
      $.evolve({ activeIndex: clampStep(index, $.props.block.steps.length) })
  },
  view: (h, model) => {
    const { block } = h.props
    const steps = block.steps
    const total = steps.length
    const activeIdx = clampStep(model.activeIndex, total)
    const items = steps.map((_, index) => ({ value: String(index) }))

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
      total > 0 &&
        Tabs(h, {
          props: {
            tabs: items,
            value: String(activeIdx),
            activateOnFocus: true,
            loopFocus: false
          },
          onEmit: {
            Selected: ({ value }) =>
              StepperMessage.Select({ index: Number(value) })
          },
          view: (tabs) =>
            tabs.root(h.div.class("ev-walk")).children(
              tabs
                .list(h.div.class("ev-steps").attr("aria-label", block.title))
                .children(
                  ...steps.map((step, index) =>
                    tabs
                      .tab({ element: h.button, value: String(index) })
                      .children(`${String(index + 1)}. ${step.label}`)
                  )
                ),
              ...steps.map((step, index) =>
                tabs
                  .panel({
                    element: h.div.class("ev-stage"),
                    value: String(index)
                  })
                  ?.children(
                    h.p.children(step.summary),
                    step.code !== undefined &&
                      h.pre
                        .class("ev-code")
                        .children(
                          h.code.children(
                            ...renderSyntaxTokens(h, step.code, step.lang)
                          )
                        ),
                    renderCallout(h, step.callout)
                  )
              ),
              h.div.class("ev-step-nav").children(
                h.button
                  .class("ev-action")
                  .attrs({
                    type: "button",
                    "aria-disabled": activeIdx === 0 ? "true" : "false"
                  })
                  .on("click", StepperMessage.Select({ index: activeIdx - 1 }))
                  .children("Previous"),
                h.span
                  .attr("aria-live", "polite")
                  .children(
                    `Step ${String(activeIdx + 1)} of ${String(total)}: ${steps[activeIdx]?.label ?? ""}`
                  ),
                h.button
                  .class("ev-action")
                  .attrs({
                    type: "button",
                    "aria-disabled": activeIdx === total - 1 ? "true" : "false"
                  })
                  .on("click", StepperMessage.Select({ index: activeIdx + 1 }))
                  .children("Next")
              )
            )
        })
    )
  }
})
