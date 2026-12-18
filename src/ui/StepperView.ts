import * as Html from "effect/ui/html/Html"
import { RadioGroup } from "effect/ui/kit"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { StepperBlockSchema } from "../schema/blocks.js"
import { renderCallout } from "./helpers.js"
import { renderSyntaxTokens } from "./PanelView.js"

const Message = UiSchema.TaggedEnum({ Marked: { value: Schema.String } })

export const StepperView = Html.component({
  name: "StepperView",
  props: Schema.Struct({ block: StepperBlockSchema }),
  model: Schema.Struct({ marked: Schema.String }),
  message: Message
}).make({
  init: () => ({ marked: "0" }),
  update: { Marked: ($, { value }) => $.evolve({ marked: value }) },
  view: (h, model) => {
    const { block } = h.props
    const items = block.steps.map((_, index) => ({ value: String(index) }))
    return h.section.class("ev-panel").children(
      h.h2.class("ev-title").children(block.title),
      block.subtitle !== undefined &&
        h.p.class("ev-sub").children(block.subtitle),
      items.length > 0 &&
        RadioGroup(h, {
          props: { items, value: model.marked },
          onEmit: { Picked: Message.Marked },
          view: (group) =>
            group
              .root(
                h.div
                  .class("ev-read-steps")
                  .attr("aria-label", `Mark your place in ${block.title}`)
              )
              .children(
                ...block.steps.map((step, index) =>
                  h.section.children(
                    h.h3.children(
                      group
                        .radio({
                          element: h.button.attr("data-ev-first-read", ""),
                          value: String(index)
                        })
                        .children(`${String(index + 1)}. ${step.label}`)
                    ),
                    h.p.attr("data-ev-first-read", "").children(step.summary),
                    step.code !== undefined &&
                      h.pre
                        .class("ev-code")
                        .attr("data-ev-first-read", "")
                        .children(
                          h.code.children(
                            ...renderSyntaxTokens(h, step.code, step.lang)
                          )
                        ),
                    step.callout !== undefined &&
                      h.div
                        .attr("data-ev-first-read", "")
                        .children(renderCallout(h, step.callout))
                  )
                )
              )
        })
    )
  }
})
