import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Predicate } from "effect"
import { HtmlServer } from "effect/ui/html"
import { auditMarkup } from "effect-ui-extra/a11y"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile, checkStaticHtml } from "../src/compiler/check.js"
import {
  decodeVisualDocumentSync,
  PrWorkbenchBlockSchema
} from "../src/schema/index.js"
import { VisualApp } from "../src/ui/App.js"

const names = [
  "workweek",
  "accuracy",
  "rates",
  "linked",
  "connected",
  "scatter",
  "requests",
  "variants",
  "illustration",
  "flow",
  "map",
  "simulation",
  "derivation"
]
const load = async (name: string) =>
  decodeVisualDocumentSync(await Bun.file(`examples/${name}.json`).json())

test.each(names)(
  "the %s example keeps its evidence and controls in both outputs",
  async (name) => {
    const input = await load(name)
    expect(input.context).toBeDefined()
    for (const mode of ["t3", "standalone"] as const) {
      const { html, doc, warnings } = await Effect.runPromise(
        compileVisualDocument(input, { mode })
      )
      if (!doc) throw new Error("Missing document")
      expect(warnings).toEqual([])
      expect(checkStaticHtml(html)).toEqual([])
      expect(doc.blocks).toEqual(input.blocks)
      expect(html).not.toMatch(/<(script|link|img)[^>]+(src|href)=["']https?:/i)
      const rendered = await Effect.runPromise(
        HtmlServer.renderToHtml(VisualApp, { doc })
      )
      expect(auditMarkup(rendered.html)).toEqual([])
      for (const block of input.blocks)
        expect(rendered.html).toContain(block.title)
    }
  }
)

test.skipIf(Bun.which("agent-browser") === null)(
  "browser checks changed settings, date spacing, real zeros and mixed feature bundles",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "ev-interactive-"))
    try {
      const docs = await Promise.all(names.map(load))
      const week = docs[0]?.blocks[0]
      if (!Predicate.isTagged(week, "Playground"))
        throw new Error("Missing workweek trial")
      const { html } = await Effect.runPromise(
        compileVisualDocument({
          title: "Example gallery",
          blocks: [
            {
              ...week,
              controls: [
                ...week.controls.slice(1),
                ...week.controls.slice(0, 1)
              ]
            },
            ...docs.flatMap((doc) => doc.blocks),
            PrWorkbenchBlockSchema.make({ title: "Review", files: [] })
          ]
        })
      )
      const path = join(dir, "gallery.html")
      const audit = async (content: string) => {
        await writeFile(path, content)
        return Effect.runPromise(checkHtmlFile(path, { browser: true }))
      }
      expect(await audit(html)).toEqual([])
      const faults = await audit(
        html
          .replace(
            "</style>",
            `
      .ev-panel:has(.ev-choices:first-of-type button:nth-child(2)[aria-checked=true]) .ev-paired .ev-measure { visibility:hidden; }
    </style>`
          )
          .replace(
            "</body>",
            `<script>
      new MutationObserver(() => {
        for (const point of document.querySelectorAll('circle[data-index="1"][data-series="0"]')) point.setAttribute('cx','222')
      }).observe(document.body,{childList:true,subtree:true})
    </script></body>`
          )
      )
      expect(faults.join("\n")).toContain("After interaction:")
      expect(faults.join("\n")).toContain(
        "horizontal spacing does not match elapsed time"
      )
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60_000
)
