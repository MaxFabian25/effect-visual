import { Schema } from "effect"
import {
  FigureBlockSchema,
  PlaygroundBlockSchema,
  PlaygroundSelectControlSchema
} from "../schema/index.js"
import type { FigureDrawing, VisualDocument } from "../schema/index.js"

export const TimeoutSchema = Schema.TaggedStruct("Timeout", {
  initial: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 999 })),
  add: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 999 }))
})

const label = (x: number, y: number, text: string) => ({
  x,
  y,
  text,
  anchor: "middle" as const
})

const devices = (y: number): FigureDrawing["paths"] => [
  { d: `M6 ${y - 19}h96v38H6Z`, fill: "paper" },
  { d: `M54 ${y + 19}v7m-17 0h34`, width: 2 },
  {
    d: `M245 ${y - 17}a34 8 0 0 1 68 0v34a34 8 0 0 1 -68 0Z`,
    stroke: "accent",
    fill: "tint"
  },
  { d: `M245 ${y - 17}a34 8 0 0 0 68 0`, stroke: "accent" }
]

export const timeout = ({
  initial,
  add
}: typeof TimeoutSchema.Type): VisualDocument => {
  const once = initial + add
  const twice = once + add
  const stored = { request: initial, reply: once }
  const rows = [
    {
      label: "No record",
      reply: twice,
      feedback: `Without a record, a lost reply lets the service add ${add} again, giving ${twice}.`
    },
    {
      label: "Same ID",
      reply: stored.reply,
      feedback: `The service adds ${add} once or returns the saved result. Either way the counter is ${once}.`
    },
    {
      label: "New ID",
      reply: twice,
      feedback: `The service treats a new ID as a new request. After a lost reply the counter reaches ${twice}.`
    }
  ]
  const drawing: FigureDrawing = {
    alt: `Lost request: Timed out, counter ${stored.request}. Lost reply: Timed out, counter ${stored.reply}. After one retry, in that order: ${rows.map((row) => `${row.label}: ${once} and ${row.reply}.`).join(" ")}`,
    paths: [
      ...devices(61),
      { d: "M110 61H165M159 56L165 61L159 66", stroke: "accent", width: 2 },
      { d: "M171 55l12 12m0 -12l-12 12", stroke: "warn", width: 2.5 },
      ...devices(144),
      { d: "M110 137H236M230 132L236 137L230 142", stroke: "accent", width: 2 },
      { d: "M236 156H187M193 151L187 156L193 161", stroke: "muted", width: 2 },
      { d: "M171 150l12 12m0 -12l-12 12", stroke: "warn", width: 2.5 },
      { d: "M6 191H314M6 226H314", stroke: "muted", width: 0.8 },
      { d: "M6 260H314v30H6Z", fill: "tint", stroke: "none" }
    ],
    labels: [
      label(54, 15, "Your screen"),
      label(279, 15, "Counter"),
      label(173, 47, "Lost request"),
      label(54, 66, "Timed out"),
      label(279, 66, String(stored.request)),
      label(173, 124, `Add ${add}`),
      label(54, 149, "Timed out"),
      label(279, 149, String(stored.reply)),
      label(173, 179, "Lost reply"),
      label(54, 214, "One retry"),
      label(162, 214, "Lost request"),
      label(270, 214, "Lost reply"),
      ...rows.flatMap((row, i) => {
        const y = 250 + i * 30
        return [
          label(54, y, row.label),
          label(162, y, String(once)),
          label(270, y, String(row.reply))
        ]
      })
    ]
  }
  return {
    title: "A change that timed out, and its retry",
    context: {
      conclusion: `“Timed out” tells you the app got no reply. The counter could be ${stored.request} or ${stored.reply}.`,
      source: "Simulated request and reply",
      date: "18 December 2026",
      limits:
        "One retry arrives. A service that records request IDs saves the result with the change and keeps it until the retry."
    },
    blocks: [
      FigureBlockSchema.make({
        title: `Start at ${initial}. Ask the service to add ${add}.`,
        height: 324,
        layout: "sequence",
        frames: [
          {
            drawing,
            label: "A lost reply can lead to a double count",
            equation: `${initial} + ${add} + ${add} = ${twice}`,
            caption: `If the request never arrives, the retry adds ${add} for the first time. If only the reply goes missing, the service has already stored ${stored.reply}. If the service saves each request ID with its result, reusing that ID returns the saved result instead of counting twice.`
          }
        ]
      }),
      PlaygroundBlockSchema.make({
        title: "Retry the same change",
        controls: [
          PlaygroundSelectControlSchema.make({
            id: "policy",
            label: "Retry policy",
            display: "radio",
            options: rows.map(({ label }, value) => ({ label, value }))
          })
        ],
        outputs: [
          {
            id: "request",
            label: "If the request was lost",
            expr: String(once)
          },
          {
            id: "reply",
            label: "If the reply was lost",
            expr: rows.reduceRight(
              (rest, row, i) =>
                rest
                  ? `policy == ${i} ? ${row.reply} : (${rest})`
                  : String(row.reply),
              ""
            )
          }
        ],
        feedback: rows.map((row, i) => ({
          when: `policy == ${i}`,
          text: row.feedback
        })),
        chart: {
          chartType: "hbar",
          ariaLabel: "Counter at timeout and after one retry",
          categories: ["Lost request", "Lost reply"],
          series: [
            { name: "At timeout", values: [stored.request, stored.reply] },
            { name: "After retry", values: ["request", "reply"] }
          ],
          referenceLine: { label: "Intended result", value: once }
        }
      })
    ]
  }
}
