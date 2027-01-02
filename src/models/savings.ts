import { Schema } from "effect"
import { FigureBlockSchema } from "../schema/index.js"
import type { VisualDocument } from "../schema/index.js"
import { scale } from "./scale.js"

export const SavingsSchema = Schema.TaggedStruct("Savings", {
  yearly: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 9999 })),
  lump: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 39999 })),
  ratePercent: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 }))
})

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD"
})

const microdollars = 100 ** 3
const cent = microdollars / 100
const money = (amount: number) => dollars.format(amount / microdollars)
const amount = (value: number) =>
  value > 0 && value < cent ? "under $0.01" : money(value)

const margin = (difference: number) => {
  if (difference === 0) return "tied"
  return `${amount(Math.abs(difference))} ${difference > 0 ? "ahead" : "behind"}`
}

export const savings = ({
  yearly,
  lump,
  ratePercent
}: typeof SavingsSchema.Type): VisualDocument => {
  const earn = (balance: number) => (balance * (100 + ratePercent)) / 100
  const deposit = yearly * microdollars
  const yearOne = earn(deposit) + deposit
  const yearTwo = earn(yearOne) + deposit
  const before = earn(yearTwo)
  const after = before + deposit
  const single = earn(lump * microdollars)
  const simple = deposit * 4 + (3 + 2 + 1) * (earn(deposit) - deposit)
  const lead = (after - single) / microdollars
  const simpleLead = (simple - single) / microdollars
  const range = Math.max(Math.abs(lead), Math.abs(simpleLead), 0.01)
  const gap = scale("USD", range, 12, 308, -range)
  const bar = (
    name: string,
    value: number,
    y: number,
    paint: "accent" | "muted"
  ) => {
    const end = gap.x(value)
    return {
      d: `M160 ${y - 3} H${end} v6 H160Z M${end} ${y - 7} v14`,
      measure: gap.span(name, Math.min(0, value), Math.max(0, value)),
      stroke: paint,
      fill: paint
    }
  }

  const growth = (100 + ratePercent) / 100
  const exact = yearTwo % cent === 0 && after % cent === 0
  const annual = `$${yearly.toLocaleString("en-US")}`
  const lumpSum = `$${lump.toLocaleString("en-US")}`
  const result = `The last ${annual} deposit moves the yearly saver from ${margin(before - single)} to ${margin(after - single)}. With simple interest the yearly saver would finish ${margin(simple - single)}.`
  const comparison = `Interest on deposits alone gives ${money(simple)}. Interest on past interest adds ${amount(after - simple)}.`
  return {
    title: "Compound interest on early and late savings",
    context: {
      conclusion: result,
      source:
        "Consumer Financial Protection Bureau, “How does compound interest work?” Worked example.",
      date: "18 December 2026",
      limits:
        "US dollars at a fixed annual rate, without fees or tax. Interest arrives before each deposit. The display rounds to cents, but the calculation does not."
    },
    blocks: [
      FigureBlockSchema.make({
        title: `Two ways to save at ${ratePercent}% a year`,
        subtitle: `One saver puts in ${annual} now and on each of the next three anniversaries ($${(yearly * 4).toLocaleString("en-US")} total). The other puts in ${lumpSum} once, on the second anniversary.`,
        layout: "sequence",
        height: 282,
        frames: [
          {
            label: "The third anniversary",
            equation: `${money(yearTwo)} × ${growth} + ${annual}\n${exact ? "=" : "≈"} ${money(after)}\n${lumpSum} × ${growth} = ${money(single)}`,
            caption: `The four deposits earn interest for three, two, one and zero years. ${comparison} The lump sum earns just one year of interest either way.`,
            drawing: {
              scale: gap.axis,
              alt: `On the second anniversary the balances are ${money(yearTwo)} and ${lumpSum}. One year later the yearly saver has ${money(before)} before depositing ${annual}, then ${money(after)} against ${money(single)}. ${comparison}`,
              paths: [
                { d: "M8 28 H312 M8 126 H312", stroke: "muted", width: 0.8 },
                { d: "M8 91 H312 V120 H8Z", fill: "tint", stroke: "none" },
                { d: "M160 163 V275", stroke: "muted", dash: true, width: 1 },
                { d: "M12 205 H308 M12 261 H308", stroke: "muted", width: 0.7 },
                bar("Lead with simple interest", simpleLead, 205, "muted"),
                bar("Lead with compound interest", lead, 261, "accent")
              ],
              labels: [
                { x: 8, y: 19, text: "Balance" },
                { x: 211, y: 19, text: "Yearly", anchor: "end" },
                { x: 312, y: 19, text: "Lump sum", anchor: "end" },
                { x: 8, y: 50, text: "Year 2" },
                { x: 211, y: 50, text: money(yearTwo), anchor: "end" },
                {
                  x: 312,
                  y: 50,
                  text: money(lump * microdollars),
                  anchor: "end"
                },
                { x: 8, y: 80, text: "Year 3, before" },
                { x: 211, y: 80, text: money(before), anchor: "end" },
                { x: 312, y: 80, text: money(single), anchor: "end" },
                { x: 8, y: 110, text: "After deposit" },
                { x: 211, y: 110, text: money(after), anchor: "end" },
                { x: 312, y: 110, text: money(single), anchor: "end" },
                { x: 8, y: 153, text: "Yearly behind" },
                { x: 160, y: 153, text: "Tie", anchor: "middle" },
                { x: 312, y: 153, text: "Yearly ahead", anchor: "end" },
                { x: 8, y: 187, text: "Simple interest" },
                {
                  x: 312,
                  y: 187,
                  text: margin(simple - single),
                  anchor: "end"
                },
                { x: 8, y: 243, text: "Compound interest" },
                { x: 312, y: 243, text: margin(after - single), anchor: "end" }
              ]
            }
          }
        ]
      })
    ]
  }
}
