import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Window } from "happy-dom"
import { decodeVisualDocumentSync } from "../src/schema/index.js"
import { generateVisualStylesheet } from "../src/theme/styles.js"
import { VisualApp } from "../src/ui/App.js"

const chart = (chartType: string, count: number) => ({
  ariaLabel: "Hours",
  chartType,
  categories: ["Mon", "Tue"],
  series: Array.from({ length: count }, (_, i) => ({
    name: `Team ${String(i + 1)}`,
    values: [i + 1, i + 2]
  }))
})

const documents = (chartType: string, count: number) => [
  {
    title: "Hours",
    blocks: [{ _tag: "Chart", title: "Hours", ...chart(chartType, count) }]
  },
  {
    title: "Hours",
    blocks: [
      {
        _tag: "Playground",
        title: "Hours",
        controls: [],
        outputs: [],
        chart: chart(chartType, count)
      }
    ]
  }
]

const flow = (count: number) => ({
  title: "Hours",
  blocks: [
    {
      _tag: "Flow",
      title: "Hours",
      ariaLabel: "Hours by team",
      unit: "h",
      links: Array.from({ length: count }, (_, i) => ({
        from: `Team ${String(i + 1)}`,
        to: "Support",
        value: i + 1
      }))
    }
  ]
})

const colours = async (input: unknown, marks: string, attribute: string) => {
  const doc = decodeVisualDocumentSync(input)
  const { html } = await Effect.runPromise(
    HtmlServer.renderToHtml(VisualApp, { doc })
  )
  const win = new Window()
  const dom = new win.DOMParser().parseFromString(html, "text/html")
  const found = [...dom.querySelectorAll(marks)].map((mark) =>
    mark.getAttribute(attribute)
  )
  win.close()
  return found
}

describe("Every series has a colour of its own", () => {
  test.each([
    ["stacked", '[data-category="Mon"] rect', "fill"],
    ["grouped", '[data-category="Mon"] rect', "fill"],
    ["bar", '[data-category="Mon"] rect', "fill"],
    ["hbar", '[data-category="Mon"] rect', "fill"],
    ["line", 'path[fill="none"]', "stroke"],
    ["area", 'path[fill="none"]', "stroke"],
    ["sparkline", 'path[fill="none"]', "stroke"]
  ])(
    "%s draws six series in six colours and refuses a seventh",
    async (chartType, marks, attribute) => {
      for (const six of documents(chartType, 6)) {
        const found = await colours(six, marks, attribute)
        expect(found).toHaveLength(6)
        expect(new Set(found).size).toBe(6)
      }
      for (const seven of documents(chartType, 7))
        expect(() => decodeVisualDocumentSync(seven)).toThrow(
          'this one has 7 series. Add the smallest up as "Other"'
        )
    }
  )

  test("a flow draws six sources in six colours and refuses a seventh", async () => {
    const found = await colours(flow(6), "path[opacity]", "fill")
    expect(found).toHaveLength(6)
    expect(new Set(found).size).toBe(6)
    expect(() => decodeVisualDocumentSync(flow(7))).toThrow(
      "this one has 7 sources"
    )
  })

  test("the six colours differ in every style, in light and in dark", () => {
    const styles = [
      ...generateVisualStylesheet([]).matchAll(
        /--ev-chart-(\d): light-dark\((oklch\([^)]*\)), (oklch\([^)]*\))\)/g
      )
    ]
    expect(styles).toHaveLength(3 * 6)
    for (let style = 0; style < 3; style++) {
      const six = styles.slice(style * 6, style * 6 + 6)
      expect(six.map((match) => match[1])).toEqual([..."123456"])
      for (const scheme of [2, 3])
        expect(new Set(six.map((match) => match[scheme])).size).toBe(6)
    }
  })
})
