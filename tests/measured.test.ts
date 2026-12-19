import { expect, test } from "vite-plus/test"
import { Effect } from "effect"
import {
  decodeVisualDocument,
  decodeVisualDocumentSync,
  FigureBlockSchema
} from "../src/schema/index.js"

const scale = { left: 0, right: 320, min: -10, max: 30, unit: "m" }
const span = { name: "Runway", unit: "m", left: -10, right: 30 }
const figure = FigureBlockSchema.make({
  title: "Distance",
  layout: "sequence",
  height: 100,
  frames: [
    {
      label: "Runway",
      caption: "The origin is 10 m from the start.",
      drawing: { alt: "The runway ends at 30 m.", paths: [{ d: "M0 50H320" }] }
    }
  ]
})
const drawing = (axis: unknown, measure: unknown, d = "M0 50H320") => ({
  title: "Where does the runway end?",
  blocks: [
    {
      ...figure,
      frames: [
        {
          ...figure.frames[0],
          drawing: {
            ...figure.frames[0].drawing,
            ...(axis === undefined ? {} : { scale: axis }),
            paths: [{ d, measure }]
          }
        }
      ]
    }
  ]
})

test("a measured drawing preserves spans, either edge and zero in data units", () => {
  for (const measure of [
    span,
    { name: "Start", unit: "m", left: -10 },
    { name: "End", unit: "m", right: 30 }
  ]) {
    const doc = drawing(scale, measure)
    expect<unknown>(decodeVisualDocumentSync(doc)).toEqual(doc)
  }
  const zero = drawing(
    scale,
    { name: "Origin", unit: "m", left: 0, right: 0 },
    "M80 10V70"
  )
  expect<unknown>(decodeVisualDocumentSync(zero)).toEqual(zero)
})

test("a measurement requires an ordered finite scale and a matching unit and range", () => {
  for (const doc of [
    drawing(undefined, span),
    drawing({ ...scale, min: 30 }, { name: "End", unit: "m", right: 30 }),
    drawing({ ...scale, unit: " " }, { ...span, unit: " " }),
    ...[
      { left: -1 },
      { right: 321 },
      { left: 160, right: 160 },
      { left: 180, right: 160 },
      { max: -11 },
      { max: Infinity },
      { min: -Number.MAX_VALUE, max: Number.MAX_VALUE },
      { onclick: "alert(0)" }
    ].map((change) => drawing({ ...scale, ...change }, span)),
    ...[
      { name: "Runway", unit: "m" },
      { ...span, name: " " },
      { ...span, unit: "km" },
      { ...span, left: -11 },
      { ...span, right: 31 },
      { name: "Start", unit: "m", left: 31 },
      { name: "End", unit: "m", right: -11 },
      { ...span, right: NaN },
      { ...span, left: 20, right: 10 },
      { ...span, transform: "translate(10 0)" }
    ].map((measure) => drawing(scale, measure))
  ]) {
    const error = Effect.runSync(Effect.flip(decodeVisualDocument(doc)))
    expect(error._tag).toBe("SpecDecodeError")
  }
})
