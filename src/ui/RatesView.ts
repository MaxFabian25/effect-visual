import type * as Html from "effect/ui/html/Html"
import type { RatesBlock } from "../schema/comparisons.js"
import { formatNumber } from "./helpers.js"

const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumSignificantDigits: 6
})

export const renderRates = <M>(h: Html.H<M>, block: RatesBlock) => {
  const { rows, population, pool } = block
  const render = ({
    label,
    numerator,
    denominator
  }: RatesBlock["rows"][number]) => {
    const rate = denominator === 0 ? undefined : numerator / denominator
    const labelRate = rate === undefined ? "No base" : percent.format(rate)
    return h.div.class("ev-rate").children(
      h.strong(label),
      h.span
        .class("ev-rate-rail")
        .attr("aria-hidden", "true")
        .children(
          rate !== undefined && h.span.attr("style", `width:${rate * 100}%`)
        ),
      h.span.children(
        `${formatNumber(numerator)} of ${formatNumber(denominator)}`
      ),
      h.strong(
        numerator < denominator && labelRate === "100%" ? "<100%" : labelRate
      )
    )
  }
  return h.section.class("ev-panel").children(
    h.h2.class("ev-title").children(block.title),
    block.subtitle && h.p.class("ev-sub").children(block.subtitle),
    h.div.class("ev-rates").children(
      ...rows.map(render),
      pool === true &&
        render({
          label: "Combined",
          numerator: rows.reduce((sum, row) => sum + row.numerator, 0),
          denominator: rows.reduce((sum, row) => sum + row.denominator, 0)
        })
    ),
    h.p
      .class("ev-sub")
      .children(
        pool
          ? "Each person or observation counts once. The combined rate uses the total counts."
          : population === "disjoint"
            ? "The groups are separate."
            : population === "overlapping"
              ? "The groups overlap. Adding their counts would double-count some observations."
              : "Overlap is unknown. Read each group separately."
      )
  )
}
