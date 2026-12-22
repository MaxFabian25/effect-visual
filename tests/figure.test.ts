import { expect, test } from "bun:test"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { auditMarkup } from "effect-ui-extra/a11y"
import { Window } from "happy-dom"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkStaticHtml } from "../src/compiler/check.js"
import {
  decodeVisualDocument,
  decodeVisualDocumentSync,
  FigureBlockSchema,
  PanelBlockSchema,
  PrWorkbenchBlockSchema,
  SequenceBlockSchema
} from "../src/schema/index.js"
import type { FigureDrawing } from "../src/schema/index.js"
import { VisualApp } from "../src/ui/App.js"

const drawing: FigureDrawing = {
  alt: "The diagonal joins opposite corners of the square.",
  paths: [
    { d: "M20,10h80v80H20Z", fill: "tint" },
    { d: "M20 10 100 90", stroke: "accent", dash: true }
  ],
  labels: [{ x: 60, y: 112, anchor: "middle", text: "8 cm" }],
  notes: [{ x: 130, y: 48, label: "Diagonal", text: "Two equal triangles." }]
}
const first = {
  label: "Cut the square in half",
  caption: "Each half has half the area.",
  drawing
}
const second = {
  label: "Calculate one half",
  equation: "8² ÷ 2 = 32 cm²",
  caption: "The two halves add to 64 cm²."
}
const figure = FigureBlockSchema.make({
  title: "Area of one triangle",
  layout: "sequence",
  height: 120,
  frames: [first, second]
})
const documentWith = (block: unknown) => ({
  title: "Geometry",
  blocks: [block]
})

test("the initial document shows every drawing, note and calculation in order", async () => {
  const doc = decodeVisualDocumentSync(documentWith(figure))
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(VisualApp, { doc })
  )
  expect(auditMarkup(html)).toEqual([])
  const win = new Window()
  try {
    const page = new win.DOMParser().parseFromString(html, "text/html")
    const frames = page.querySelectorAll("figure")
    expect(frames).toHaveLength(2)
    const art = frames[0]?.querySelector('svg[role="img"]')
    expect(art?.getAttribute("aria-label")).toBe(drawing.alt)
    expect(art?.querySelectorAll("path")).toHaveLength(2)
    expect(
      Array.from(art?.querySelectorAll("text") ?? [], (s) => s.textContent)
    ).toEqual(["8 cm", "1"])
    const captions = Array.from(
      frames,
      (f) => f.querySelector("figcaption")?.textContent
    )
    for (const text of [
      first.label,
      first.caption,
      "Diagonal",
      "Two equal triangles."
    ])
      expect(captions[0]).toContain(text)
    for (const text of [second.label, second.equation, second.caption])
      expect(captions[1]).toContain(text)
    expect(page.querySelector("button, [hidden], details")).toBeNull()
  } finally {
    win.close()
  }
})

test("parallel drawings keep a common scale and treat all explanatory text as text", async () => {
  const literal = '</script><img src="https://example.com/image">'
  const pair = {
    ...figure,
    layout: "parallel",
    frames: [first, { ...second, drawing, caption: literal }]
  }
  for (const mode of ["t3", "standalone"] as const) {
    const { html, doc } = await Effect.runPromise(
      compileVisualDocument(
        {
          title: "Compare",
          blocks: [
            pair,
            SequenceBlockSchema.make({
              title: "Publishing the comparison",
              ariaLabel: "The draft goes to the editor",
              actors: [
                { id: "author", label: "Author" },
                { id: "editor", label: "Editor" }
              ],
              steps: [{ from: "author", to: "editor", label: "Send the draft" }]
            }),
            PanelBlockSchema.make({ title: "Summary" }),
            PrWorkbenchBlockSchema.make({ title: "Review", files: [] })
          ]
        },
        { mode }
      )
    )
    if (!doc) throw new Error("Missing document")
    expect(checkStaticHtml(html)).toEqual([])
    expect(html).not.toContain(literal)
    const mounted = await Effect.runPromise(
      HtmlServer.renderToHtml(VisualApp, { doc })
    )
    const win = new Window()
    try {
      const page = new win.DOMParser().parseFromString(
        mounted.html,
        "text/html"
      )
      expect(
        Array.from(page.querySelectorAll("figure svg"), (s) =>
          s.getAttribute("viewBox")
        )
      ).toEqual(["0 0 320 120", "0 0 320 120"])
      expect(page.querySelector("img")).toBeNull()
      expect(page.body.textContent).toContain(literal)
      expect(page.body.textContent).toContain("Send the draft")
      expect(page.body.textContent).toContain("Summary")
      expect(page.body.textContent).toContain("Review")
    } finally {
      win.close()
    }
  }
})

test("SVG paths accept relative commands, curves, packed flags and repeated parameters", () => {
  const paths = [
    { d: "m5 5 10 5 5-5z M3.1.5L9,11" },
    { d: "M20 30A10 10 0 0140 30a10 10 0 01-20 0Z" },
    { d: "M0 10C10 10 30 25 40 20S55 35 65 20Q80 25 95 15T105 30" }
  ]
  const doc = documentWith({
    ...figure,
    frames: [{ ...first, drawing: { ...drawing, paths } }]
  })
  expect(decodeVisualDocumentSync(doc).blocks).toHaveLength(1)
})

test("reject malformed frames, clipped anchors and unsupported drawing fields", () => {
  expect(decodeVisualDocumentSync(documentWith(figure)).blocks).toHaveLength(1)
  const withArt = (fields: object) => ({
    ...figure,
    frames: [{ ...first, drawing: { ...drawing, ...fields } }]
  })
  for (const bad of [
    { ...figure, frames: [] },
    { ...figure, height: 401 },
    { ...figure, height: 80 },
    { ...figure, frames: [{ label: "Empty", caption: "Missing artwork" }] },
    { ...figure, frames: [{ ...second, equation: " " }] },
    withArt({ alt: " " }),
    withArt({ paths: [] }),
    withArt({ labels: [{ x: Infinity, y: 12, text: "A" }] }),
    withArt({ notes: [{ x: 319, y: 30, label: "A", text: "Edge" }] }),
    ...[
      { d: "M0 0 L" },
      { d: "M0 0" },
      { d: "M0 0 L40 40 20" },
      { d: "M0 0 L1\u00a0 10 10" },
      { d: "M0 0 L1e400 0" },
      { d: "M0 0 L1 1,,2 2" },
      { d: "M1 1 A2 2 0 4 0 5 5" },
      { d: 'M1 1L4 5" onload="alert(1)' },
      { d: "M1 1L4 5", fill: "url(https://example.com)" },
      { d: "M1 1L4 5", style: "display:none" },
      { d: "M1 1L4 5", stroke: "none" },
      { d: "M1 1L4 5", width: 0 }
    ].map((path) => withArt({ paths: [path] }))
  ]) {
    const error = Effect.runSync(
      Effect.flip(decodeVisualDocument(documentWith(bad)))
    )
    expect(error._tag).toBe("SpecDecodeError")
  }
})
