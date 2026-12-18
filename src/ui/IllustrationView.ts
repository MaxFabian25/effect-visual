import { Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import { IllustrationBlockSchema } from "../schema/scenes.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const Message = UiSchema.TaggedEnum({ Selected: { index: Schema.Int } })

export const IllustrationView = Html.component({
  name: "IllustrationView",
  props: Schema.Struct({ block: IllustrationBlockSchema }),
  model: Schema.Struct({ selected: Schema.Int }),
  message: Message
}).make({
  init: () => ({ selected: 0 }),
  update: { Selected: ($, { index }) => $.evolve({ selected: index }) },
  view: (h, model) => {
    const { block } = h.props
    const current = block.steps[model.selected]
    return h.section.class("ev-panel").children(
      h.h2.class("ev-title").children(block.title),
      block.subtitle !== undefined &&
        h.p.class("ev-sub").children(block.subtitle),
      h.ol
        .class("ev-drawing", block.steps.length > 4 && "ev-drawing-long")
        .attr("aria-label", block.ariaLabel)
        .children(
          ...block.steps.map((step, index) => {
            const label = `${String(index + 1)}. ${step.label}`
            const contentId = h.id("contents", index)
            const detailId = h.id("detail", index)
            return h.li.children(
              h.button
                .attrs({
                  type: "button",
                  "aria-label": label,
                  "aria-pressed": model.selected === index ? "true" : "false",
                  "aria-describedby": `${contentId} ${detailId}`
                })
                .on("click", Message.Selected({ index }))
                .children(
                  h.strong.attr("data-ev-first-read", "").children(label),
                  h.span
                    .class("ev-object", `ev-object-${step.kind}`)
                    .id(contentId)
                    .children(
                      ...step.contents.map((line) =>
                        h.span.attr("data-ev-first-read", "").children(line)
                      )
                    )
                ),
              h.p
                .id(detailId)
                .attr("data-ev-first-read", "")
                .children(step.detail)
            )
          })
        ),
      current &&
        ScenarioCopy(h, {
          key: "copy",
          props: {
            text: [
              block.title,
              `${String(model.selected + 1)}. ${current.label}`,
              ...current.contents,
              current.detail
            ].join("\n")
          }
        })
    )
  }
})
