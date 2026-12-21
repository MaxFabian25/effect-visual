import { describe, expect, test } from "bun:test"
import { Effect, Exit } from "effect"
import {
  decodeVisualDocument,
  decodeVisualDocumentSync
} from "../src/schema/index.js"

describe("VisualDocument schema", () => {
  test("decodes a valid VisualDocument with multiple block kinds", () => {
    const raw: unknown = JSON.parse(`{
      "title": "Architecture Overview",
      "subtitle": "Core pipeline",
      "style": "nova",
      "mode": "t3",
      "blocks": [
        {
          "_tag": "Graph",
          "title": "Service Graph",
          "ariaLabel": "Service dependency graph",
          "nodes": [
            { "id": "api", "label": "API", "ariaLabel": "Application API service", "tone": "accent" },
            { "id": "db", "label": "Postgres", "tone": "ok" }
          ],
          "edges": [{ "from": "api", "to": "db", "label": "queries", "tone": "ok" }]
        },
        {
          "_tag": "Playground",
          "title": "Latency Budget",
          "controls": [
            {
              "_tag": "Range",
              "id": "rps",
              "label": "Requests/sec",
              "min": 10,
              "max": 1000,
              "value": 250,
              "unit": "req/s"
            },
            {
              "_tag": "Toggle",
              "id": "cache",
              "label": "Enable Cache",
              "value": true
            }
          ],
          "outputs": [
            {
              "id": "p99",
              "label": "Estimated P99",
              "expr": "cache ? rps * 0.2 : rps * 0.8",
              "unit": "ms"
            }
          ]
        }
      ]
    }`)

    const doc = decodeVisualDocumentSync(raw)
    expect(doc.title).toBe("Architecture Overview")
    expect(doc.blocks).toHaveLength(2)
    expect(doc.blocks[0]?._tag).toBe("Graph")
    expect(doc.blocks[1]?._tag).toBe("Playground")

    const effectDoc = Effect.runSync(decodeVisualDocument(raw))
    expect(effectDoc).toEqual(doc)
  })

  test("rejects excess properties such as sliders on Playground", () => {
    const invalidDoc: unknown = JSON.parse(
      '{"title":"Bad Playground","blocks":[{"_tag":"Playground","title":"Invalid","controls":[],"outputs":[],"sliders":[]}]}'
    )

    expect(() => decodeVisualDocumentSync(invalidDoc)).toThrow()

    const exit = Effect.runSyncExit(decodeVisualDocument(invalidDoc))
    expect(Exit.isFailure(exit)).toBe(true)
  })

  test("rejects excess top-level properties on VisualDocument", () => {
    const invalidTopLevel: unknown = JSON.parse(
      '{"title":"Bad Root","blocks":[],"sliders":[]}'
    )

    expect(() => decodeVisualDocumentSync(invalidTopLevel)).toThrow()
  })
})
