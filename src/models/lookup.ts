import { Schema } from "effect"
import { FigureBlockSchema } from "../schema/index.js"
import type { FigureDrawing, VisualDocument } from "../schema/index.js"
import { scale } from "./scale.js"

export const LookupSchema = Schema.TaggedStruct("Lookup", {
  target: Schema.String.check(Schema.isPattern(/^[A-Z][a-z]{1,14}$/u))
})

const fruit = [
  { id: 1, name: "Pear", price: 7 },
  { id: 2, name: "Plum", price: 1 },
  { id: 3, name: "Apple", price: 6 },
  { id: 4, name: "Peach", price: 4 },
  { id: 5, name: "Fig", price: 9 },
  { id: 6, name: "Lime", price: 2 }
]
const index = [...fruit].sort((a, b) => a.name.localeCompare(b.name, "en"))
const row = (position: number) => 62 + position * 27

export const lookup = ({
  target
}: typeof LookupSchema.Type): VisualDocument => {
  const match = index.find((entry) => entry.name === target)
  const count = match ? 1 : 0
  const visits = scale("rows", fruit.length, 12, 308)
  const result = match ? `return a price of ${match.price}` : "return no rows"
  const route = match
    ? `In the alphabetical index, ${target} points to row ${match.id}. SQLite reads that row to get the price, ${match.price}.`
    : `The name index has no entry for ${target}, so SQLite skips the table.`
  const highlight: FigureDrawing["paths"][number][] = []
  if (match) {
    const from = row(index.indexOf(match))
    const to = row(fruit.indexOf(match))
    highlight.push(
      {
        d: `M6 ${from - 12} h92 v24 h-92Z M146 ${to - 12} h124 v24 h-124Z`,
        fill: "tint",
        stroke: "accent",
        width: 1
      },
      {
        d: `M99 ${from} C124 ${from} 118 ${to} 142 ${to} m-6 -4 6 4 -6 4`,
        stroke: "accent",
        width: 2
      }
    )
  }
  return {
    title: `Looking up ${target} with and without an index`,
    context: {
      conclusion: `Both searches ${result}. With the index, SQLite checks ${count} table ${match ? "row" : "rows"} instead of ${fruit.length}.`,
      source:
        "SQLite, Query Planning, sections 1.1 and 1.3. Example fruit table.",
      date: "18 December 2026",
      limits:
        "Logical table rows visited in these two plans. The count excludes index comparisons and says nothing about disk reads or elapsed time."
    },
    blocks: [
      FigureBlockSchema.make({
        title: "Two routes to the same answer",
        subtitle: `SELECT price FROM fruit WHERE name = '${target}'`,
        layout: "sequence",
        height: 328,
        frames: [
          {
            label: "The index pairs each name with a row ID",
            equation: `${fruit.length} − ${count} = ${fruit.length - count} fewer table rows`,
            caption: `The scan follows the arrows through every row because more than one row could match. ${route}`,
            drawing: {
              scale: visits.axis,
              alt: `For ${target}, the full scan checks rows ${fruit.map(({ id }) => id).join(", ")}. ${route} Both searches ${result}.`,
              paths: [
                {
                  d: "M6 48 H98 M146 48 H270 M6 218 H314",
                  width: 1,
                  stroke: "muted"
                },
                ...highlight,
                ...fruit.map(
                  ({ id }, i) =>
                    ({
                      d: `M296 ${row(i) - 12} v21 m-4 -5 4 5 4 -5`,
                      width: 2,
                      stroke: match?.id === id ? "accent" : "muted"
                    }) as const
                ),
                { d: "M12 312 H308", width: 1, stroke: "muted" },
                {
                  d: `M12 255 H${visits.x(fruit.length)} v8 H12Z`,
                  measure: visits.span("Full scan", 0, fruit.length),
                  stroke: "none",
                  fill: "muted"
                },
                {
                  d: `M12 308 H${visits.x(count)} v8 H12Z`,
                  measure: visits.span(
                    "Table fetches after index lookup",
                    0,
                    count
                  ),
                  stroke: match ? "none" : "accent",
                  fill: "accent"
                }
              ],
              labels: [
                { x: 10, y: 17, text: "Name index" },
                { x: 151, y: 17, text: "Fruit table" },
                { x: 295, y: 17, text: "Scan", anchor: "middle" },
                { x: 10, y: 41, text: "Name" },
                { x: 92, y: 41, text: "ID", anchor: "end" },
                { x: 151, y: 41, text: "ID" },
                { x: 178, y: 41, text: "Name" },
                { x: 266, y: 41, text: "Price", anchor: "end" },
                ...index.flatMap(({ id, name }, i) => [
                  { x: 10, y: row(i) + 5, text: name },
                  {
                    x: 92,
                    y: row(i) + 5,
                    text: String(id),
                    anchor: "end" as const
                  }
                ]),
                ...fruit.flatMap(({ id, name, price }, i) => [
                  { x: 153, y: row(i) + 5, text: String(id) },
                  { x: 178, y: row(i) + 5, text: name },
                  {
                    x: 266,
                    y: row(i) + 5,
                    text: String(price),
                    anchor: "end" as const
                  }
                ]),
                { x: 8, y: 243, text: "Full scan" },
                {
                  x: 312,
                  y: 243,
                  text: `${fruit.length} table rows`,
                  anchor: "end"
                },
                { x: 8, y: 296, text: "Name index" },
                {
                  x: 312,
                  y: 296,
                  text: `${count} table ${match ? "row" : "rows"}`,
                  anchor: "end"
                }
              ]
            }
          }
        ]
      })
    ]
  }
}
