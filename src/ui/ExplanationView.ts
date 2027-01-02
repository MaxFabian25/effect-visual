import * as Schema from "effect/Schema"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import {
  LIMITS_HEADING,
  paragraphs,
  sourceSentence
} from "../core/explanation.js"
import { ExplanationSchema } from "../schema/explanation.js"
import { renderExplanationFigure, richText } from "./ExplanationFigures.js"

const ExplanationPageDef = Html.component({
  name: "ExplanationPage",
  props: Schema.Struct({ explanation: ExplanationSchema }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Noop: {} })
})

/** A page to read from top to bottom. It is rendered while compiling and holds no state. */
export const ExplanationPage = ExplanationPageDef.make({
  init: () => null,
  update: { Noop: () => null },
  view: (h) => {
    const { title, lead, source, sections, limits, evidence } =
      h.props.explanation
    const { name, url, rest } = sourceSentence(source)
    return h.main
      .attr("data-ev-explanation", "")
      .children(
        h.h1.children(...richText(h, title)),
        h.p.children(...richText(h, lead)),
        ...sections.map(({ heading, text, figure, caption }) =>
          h.section.children(
            h.h2.children(...richText(h, heading)),
            ...paragraphs(text).map((part) =>
              h.p.children(...richText(h, part))
            ),
            figure &&
              h.figure
                .attr("data-ev-figure", figure._tag)
                .children(
                  renderExplanationFigure(h, figure),
                  caption !== undefined &&
                    h.figcaption
                      .attr("data-ev-label", "")
                      .children(...richText(h, caption))
                )
          )
        ),
        h.section.children(
          h.h2.children(LIMITS_HEADING),
          h.ul.children(
            ...limits.map(({ claim, text }) =>
              h.li.children(
                h.b.children(...richText(h, claim)),
                " ",
                ...richText(h, text)
              )
            )
          )
        ),
        h.footer.children(
          url === undefined ? name : h.a.attr("href", url).children(name),
          rest,
          ...(evidence === undefined ? [] : [" ", ...richText(h, evidence)])
        )
      )
  }
})
