import { Effect, Schema } from "effect"
import * as Command from "effect/ui/Command"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"

const Message = UiSchema.TaggedEnum({
  Copy: {},
  Finished: { text: Schema.String, copied: Schema.Boolean }
})

const writeScenario = Command.make(
  "WriteScenario",
  { args: { text: Schema.String } },
  ({ text }) =>
    Effect.uninterruptible(
      Effect.tryPromise({
        try: () => navigator.clipboard.writeText(text),
        catch: () => Message.Finished({ text, copied: false })
      })
    ).pipe(
      Effect.match({
        onSuccess: () => Message.Finished({ text, copied: true }),
        onFailure: (message) => message
      })
    )
)

export const ScenarioCopy = Html.component({
  name: "ScenarioCopy",
  props: Schema.Struct({ text: Schema.String }),
  model: Schema.Struct({
    snapshot: Schema.NullOr(Schema.String),
    copied: Schema.Boolean
  }),
  message: Message
}).make({
  init: () => ({ snapshot: null, copied: false }),
  update: {
    Copy: ($) => $.evolve({ snapshot: null }).run(writeScenario.make($.props)),
    Finished: ($, { text, copied }) =>
      text === $.props.text ? $.evolve({ snapshot: text, copied }) : $.model
  },
  view: (h, model) => {
    const current = model.snapshot === h.props.text
    return h.div.class("ev-scenario").children(
      h.button
        .class("ev-action")
        .attr("type", "button")
        .on("click", Message.Copy())
        .children("Copy current scenario"),
      h.span
        .attr("role", "status")
        .children(
          current &&
            (model.copied
              ? "Copied. Paste it with your question."
              : "Select and copy the text below.")
        ),
      current &&
        !model.copied &&
        h.textarea
          .attrs({
            "aria-label": "Current scenario",
            readonly: "",
            rows: "6"
          })
          .value(h.props.text)
    )
  }
})
