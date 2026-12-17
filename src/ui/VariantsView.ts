import { Array as Arr, Schema } from "effect"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import { VariantsBlockSchema, VariantSchema } from "../schema/comparisons.js"
import { ScenarioCopy } from "./ScenarioCopy.js"

const fields = [
  ["heading", "Heading"],
  ["description", "Description"],
  ["action", "Button text"]
] as const
const Message = UiSchema.TaggedEnum({
  Pick: { index: Schema.Int },
  Edit: {
    field: Schema.Literals(["heading", "description", "action"]),
    value: Schema.String
  },
  Layout: {},
  Emphasis: {},
  Reset: {}
})

const initial = (block: typeof VariantsBlockSchema.Type) => ({
  drafts: block.variants,
  selected: 0
})

export const VariantsView = Html.component({
  name: "VariantsView",
  props: Schema.Struct({ block: VariantsBlockSchema }),
  model: Schema.Struct({
    drafts: Schema.NonEmptyArray(
      Schema.Struct({
        ...VariantSchema.fields,
        heading: Schema.String,
        description: Schema.String,
        action: Schema.String
      })
    ),
    selected: Schema.Int
  }),
  message: Message
}).make({
  init: ($) => initial($.props.block),
  update: {
    Pick: ($, { index }) => $.evolve({ selected: index }),
    Edit: ($, { field, value }) =>
      $.evolve({
        drafts: (all) =>
          Arr.map(all, (d, i) =>
            i === $.model.selected ? { ...d, [field]: value } : d
          )
      }),
    Layout: ($) =>
      $.evolve({
        drafts: (all) =>
          Arr.map(all, (d, i) =>
            i === $.model.selected
              ? { ...d, layout: d.layout === "inline" ? "stacked" : "inline" }
              : d
          )
      }),
    Emphasis: ($) =>
      $.evolve({
        drafts: (all) =>
          Arr.map(all, (d, i) =>
            i === $.model.selected
              ? { ...d, emphasis: d.emphasis === "solid" ? "outline" : "solid" }
              : d
          )
      }),
    Reset: ($) => initial($.props.block)
  },
  view: (h, model) => {
    const { block } = h.props
    const draft = model.drafts[model.selected] ?? model.drafts[0]
    const text = [
      block.title,
      `Selected design: ${draft.name}`,
      ...fields.map(([field, label]) => `${label}: ${draft[field]}`),
      `Layout: ${draft.layout}`,
      `Button: ${draft.emphasis}`
    ].join("\n")
    return h.section.class("ev-panel").children(
      h.div
        .class("ev-panel-head")
        .children(
          h.div.children(
            h.h2.class("ev-title").children(block.title),
            block.subtitle && h.p.class("ev-sub").children(block.subtitle)
          ),
          h.button
            .class("ev-action")
            .attr("type", "button")
            .on("click", Message.Reset())
            .children("Reset")
        ),
      h.div.class("ev-variants").children(
        ...model.drafts.map((variant, i) =>
          h.button
            .class("ev-design")
            .attrs({
              type: "button",
              "aria-label": `Edit ${variant.name}`,
              "aria-describedby": h.id("preview", i),
              "aria-pressed": i === model.selected ? "true" : "false"
            })
            .on("click", Message.Pick({ index: i }))
            .children(
              h.span.class("ev-design-name").children(variant.name),
              h.span
                .id(h.id("preview", i))
                .class(
                  "ev-mock",
                  variant.layout === "inline" && "ev-mock-inline"
                )
                .children(
                  h.span.children(
                    h.strong(variant.heading),
                    h.span.children(variant.description)
                  ),
                  h.span
                    .class(
                      "ev-mock-action",
                      variant.emphasis === "solid" && "ev-mock-solid"
                    )
                    .children(variant.action)
                )
            )
        )
      ),
      h.h3.class("ev-design-editor").children(`Editing ${draft.name}`),
      h.div.class("ev-controls").children(
        ...fields.map(([field, label]) =>
          h.label.class("ev-field").children(
            h.span.class("ev-field-label").children(label),
            h.input
              .class("ev-search")
              .attr("type", "text")
              .value(draft[field])
              .on("input", ({ value }) => Message.Edit({ field, value }))
          )
        ),
        h.button
          .class("ev-toggle")
          .attrs({
            type: "button",
            "aria-pressed": draft.layout === "inline" ? "true" : "false"
          })
          .on("click", Message.Layout())
          .children("Button beside text"),
        h.button
          .class("ev-toggle")
          .attrs({
            type: "button",
            "aria-pressed": draft.emphasis === "solid" ? "true" : "false"
          })
          .on("click", Message.Emphasis())
          .children("Filled button")
      ),
      ScenarioCopy(h, { key: "copy", props: { text } })
    )
  }
})
