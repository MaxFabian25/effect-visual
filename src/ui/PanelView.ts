import type { Html } from "effect/ui/html"
import { tokenizeCode } from "../core/syntax.js"
import type { PanelBlock } from "../schema/blocks.js"
import { checklistItems, panelHeading, renderCallout } from "./helpers.js"

export const renderSyntaxTokens = <M>(
  h: Html.H<M>,
  code: string,
  lang?: string
) =>
  tokenizeCode(code, lang).map((tok) =>
    tok.kind === "plain"
      ? tok.text
      : h.span.class(`ev-syn-${tok.kind}`).children(tok.text)
  )

export const renderPanelBlock = <M>(h: Html.H<M>, block: PanelBlock) =>
  h.section
    .class("ev-panel")
    .children(
      panelHeading(h, block),
      ...(block.paragraphs ?? []).map((para) => h.p.children(para)),
      block.code !== undefined &&
        h.pre
          .class("ev-code")
          .children(
            h.code.children(...renderSyntaxTokens(h, block.code, block.lang))
          ),
      renderCallout(h, block.callout),
      block.checklist !== undefined &&
        block.checklist.length > 0 &&
        h.ul
          .class("ev-checklist")
          .children(...checklistItems(h, block.checklist))
    )
