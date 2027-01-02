import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { Window } from "happy-dom"
import { EXPLANATION_OVERVIEW } from "../src/cli/explanationOverview.js"
import {
  compileVisualDocument,
  compileVisualFile
} from "../src/compiler/build.js"
import type { CompileOptions } from "../src/compiler/build.js"
import { checkStaticHtml } from "../src/compiler/check.js"
import { pageAllowance } from "../src/core/explanation.js"
import {
  AmountsFigureSchema,
  BranchSourceSchema,
  DrawingFigureSchema,
  FitFigureSchema,
  LayersFigureSchema,
  PullRequestSourceSchema,
  StepsFigureSchema,
  TimelineFigureSchema,
  ViewsFigureSchema
} from "../src/schema/explanation.js"
import type {
  ChangeSource,
  ExplanationFigure
} from "../src/schema/explanation.js"

const EXAMPLES = ["small", "large"].map(
  (name) =>
    [
      name,
      join(import.meta.dir, `../examples/explanation-${name}.json`)
    ] as const
)

const source = (core: number): ChangeSource =>
  PullRequestSourceSchema.make({
    repo: "example/shop",
    number: 12,
    url: "https://github.com/example/shop/pull/12",
    state: "merged",
    date: "2026-03-04",
    changed: { core, tests: 5000, mechanical: 5000 }
  })

const page = (figure: unknown, change: object = {}) => ({
  explanation: {
    title: "The order of a release",
    lead: "The check comes first now.",
    source: source(300),
    sections: [{ heading: "Release", text: "One figure.", figure }],
    limits: [{ claim: "A late half stays late.", text: "It isn’t faster." }],
    ...change
  }
})

const compile = (input: unknown, options?: CompileOptions) =>
  Effect.runPromise(compileVisualDocument(input, options))
const failure = (input: unknown, options?: CompileOptions) =>
  Effect.runPromise(Effect.flip(compileVisualDocument(input, options)))

/** Compiles one figure and gives the ways to read the page that the tests share. */
const draw = async (figure: ExplanationFigure) => {
  const { html } = await compile(page(figure))
  expect(checkStaticHtml(html)).toEqual([])
  const doc = new new Window().DOMParser().parseFromString(html, "text/html")
  const all = (selector: string) => [
    ...doc.querySelectorAll(`figure ${selector}`)
  ]
  return {
    all,
    texts: (selector: string) =>
      all(selector).map((el) => el.textContent.replace(/\s+/gu, " ").trim()),
    /** A position or width that the page states in percent. */
    share: (selector: string, name: string) =>
      all(selector).map((el) =>
        Number.parseFloat(
          new RegExp(`${name}:\\s*([\\d.]+)%`, "u").exec(
            el.getAttribute("style") ?? ""
          )?.[1] ?? ""
        )
      ),
    description: doc
      .querySelector("figure [role=img]")
      ?.getAttribute("aria-label")
  }
}

/* ---------- FIGURES ---------- */

const fitState = (left: string, right: string) => ({
  when: "09:19",
  note: "installed",
  left: { name: "Orders", version: left },
  right: { name: "answers", version: right }
})
const fit = (...states: ReadonlyArray<ReturnType<typeof fitState>>) =>
  FitFigureSchema.make({
    left: "Client",
    right: "Server",
    newest: "v2",
    states
  })

const steps = (after: number, count = 4) =>
  StepsFigureSchema.make({
    rows: [
      {
        label: "Now",
        steps: Array.from({ length: count }, (_, i) => ({
          text: `Step ${String(i + 1)}`,
          mark: i === 1
        })),
        stop: { after, text: "waits" }
      }
    ]
  })

const morning = TimelineFigureSchema.make({
  unit: "clock",
  from: "09:00",
  to: "13:00",
  ticks: ["10:00", "11:00"],
  moment: { at: "12:00", text: "both ready" },
  panels: [
    {
      label: "Before",
      lanes: [
        {
          name: "Public folder",
          spans: [
            { from: "09:00", to: "10:17", text: "`v1`" },
            { from: "10:17", to: "13:00", text: "`v2`", mark: true }
          ]
        }
      ],
      gap: { from: "10:17", to: "12:00" }
    }
  ]
})

const requests = TimelineFigureSchema.make({
  unit: "ms",
  from: 0,
  to: 2000,
  ticks: [0, 1000],
  panels: [
    {
      label: "Before",
      lanes: [
        {
          name: "Stock",
          spans: [{ from: 0, to: 20, text: "a long answer" }]
        }
      ],
      gap: { from: 0.1, to: 0.3 }
    }
  ]
})

const amounts = AmountsFigureSchema.make({
  unit: "bytes",
  rows: [
    { label: "Alone", value: 880_000 },
    { label: "Beside", note: "before", value: 1_000_000, mark: true },
    { label: "Empty", value: 0 }
  ],
  limit: { value: 900_000, text: "warns above" }
})

const layers = LayersFigureSchema.make({
  layers: [
    { name: "Browser", parts: [{ text: "Order form" }], passes: "the order" },
    { name: "Server", parts: [{ text: "Price check", mark: true }] }
  ]
})

const views = (image: string) =>
  ViewsFigureSchema.make({
    arrange: "stacked",
    views: [
      {
        label: "Output",
        lines: [{ text: "$ shop <update>" }, { text: "waiting", mark: true }]
      },
      { label: "Screen", image, alt: "The order form" }
    ]
  })

const drawing = DrawingFigureSchema.make({
  height: 100,
  frames: [
    {
      label: "After",
      drawing: {
        alt: "The tank is full.",
        paths: [{ d: "M80 10V90H220V10" }],
        labels: [{ x: 150, y: 60, text: "2 litres" }]
      }
    }
  ]
})

describe("figures", () => {
  test("Fit closes two halves only when their versions are equal", async () => {
    const { texts, all, description } = await draw(
      fit(fitState("v1", "v1"), fitState("v2", "v1"), fitState("v2", "v3"))
    )
    expect(texts(".verdict")).toEqual(["fits", "doesn’t fit", "doesn’t fit"])
    const edges = all(".half path.f").map(
      (el) => /H7 (.*) H/u.exec(el.getAttribute("d") ?? "")?.[1]
    )
    expect(edges).toHaveLength(6)
    const [v1, alsoV1, v2, , , v3] = edges
    expect(alsoV1).toBe(v1)
    expect(new Set([v1, v2, v3]).size).toBe(3)
    expect(texts(".half.new")).toEqual(["Orders v2", "Orders v2"])
    expect(texts(".piece.apart")).toEqual([
      "Orders v2answers v1",
      "Orders v2answers v3"
    ])
    const [check, cross] = ["M2 7.5l3.5 3.5L12 3.5", "M3 3l8 8M11 3l-8 8"]
    const icons = (verdict: string) =>
      all(`.verdict.${verdict} path`).map((el) => el.getAttribute("d"))
    expect(icons("good")).toEqual([check ?? ""])
    expect(icons("bad")).toEqual([cross ?? "", cross ?? ""])
    expect(description).toContain(
      "Client: Orders v2. Server: answers v1. The two don’t fit."
    )
    const ended = { ...fitState("v2", "v2"), note: "Both wait." }
    expect((await draw(fit(ended))).description).toBe(
      "09:19, Both wait. Client: Orders v2. Server: answers v2. The two fit."
    )
  })

  test("Steps puts the stop line after the step it names", async () => {
    const { texts, share, all, description } = await draw(steps(1))
    expect(share(".stop", "--at")).toEqual([25])
    // Its text stands to the left of the line, or to the right when it is too long for that.
    expect(texts(".stop.left")).toEqual(["waits"])
    const [row] = steps(1).rows
    const long = { after: 1, text: "waits for the other half" }
    const rows = [{ label: "Now", steps: row?.steps ?? [], stop: long }]
    expect(
      (await draw(StepsFigureSchema.make({ rows }))).texts(".stop.right")
    ).toEqual([long.text])
    expect(texts(".step.skipped")).toEqual(["Step 2", "Step 3", "Step 4"])
    expect(all(".stack")).toHaveLength(0)
    expect(description).toBe(
      "Now: Step 1. There it ends: waits. Not reached: Step 2 (marked), Step 3, Step 4."
    )
  })

  test("Steps stand below each other on a phone when columns are too narrow", async () => {
    expect((await draw(steps(1, 5))).all(".stack")).toHaveLength(1)
    const long = StepsFigureSchema.make({
      rows: [
        {
          label: "Now",
          steps: ["Internationalization", "Two", "Three", "Four"].map(
            (text) => ({ text })
          )
        }
      ]
    })
    expect((await draw(long)).all(".stack")).toHaveLength(1)

    const stacked = async (first: string) => {
      const steps = [first, "Two", "Three", "Four"].map((text) => ({ text }))
      const { all } = await draw(
        StepsFigureSchema.make({ rows: [{ label: "Now", steps }] })
      )
      return all(".stack").length
    }
    // Together the two halves of the second word would be too wide, and it can break between them.
    expect(await stacked("SUCCESS")).toBe(1)
    expect(await stacked("server-rendered")).toBe(0)
  })

  test("Steps takes a word that breaks after its hyphen", async () => {
    const words = ["Open", "Send server-rendered HTML", "Read", "Save", "Close"]
    const { texts } = await draw(
      StepsFigureSchema.make({
        rows: [{ label: "Now", steps: words.map((text) => ({ text })) }]
      })
    )
    expect(texts(".step")).toEqual(words)
  })

  test("Timeline works out places and lengths from times of day", async () => {
    const { texts, share, description } = await draw(morning)
    expect(texts(".length")).toEqual(["1 h 43 min"])
    expect(texts(".over")).toEqual(["both ready 12:00"])
    expect(share("[data-ev-rule]", "--at")).toEqual([75])
    expect(share(".ticks code", "--at")).toEqual([25, 50])
    expect(share(".span", "--from")).toEqual([0, 32.083])
    expect(share(".span", "--to")).toEqual([32.083, 100])
    // The scale is a piece of the day, so the first span comes from before it and the last one goes on after it.
    expect(texts(".span.opens")).toEqual(["v1"])
    expect(texts(".span.meets-next")).toEqual(["v1"])
    expect(texts(".span.runs-on")).toEqual(["v2"])
    expect(description).toContain("v2 (marked) from 10:17 to 13:00")
    expect(description).toContain("Shaded, 10:17 to 12:00: 1 h 43 min.")
  })

  test("Timeline uses any other unit, and puts a long label beside a short span", async () => {
    const { texts, all } = await draw(requests)
    expect(texts(".length")).toEqual(["0.2 ms"])
    expect(texts(".ticks code")).toEqual(["0", "1,000 ms"])
    expect(texts(".beside")).toEqual(["a long answer"])
    expect(all(".span")[0]?.textContent).toBe("")
  })

  test("a label that would stand on the line starts after it", async () => {
    const { share } = await draw({
      ...requests,
      to: 1000,
      ticks: [],
      moment: { at: 400, text: "error" },
      panels: [
        {
          label: "Now",
          lanes: [
            {
              name: "Stock",
              spans: [{ from: 200, to: 900, text: "keeps running" }]
            }
          ]
        }
      ]
    })
    // The line stands 200 ms into a span of 700 ms.
    expect(share(".span", "--label")).toEqual([28.571])
  })

  test("ticks without room keep their mark and lose their number", async () => {
    const { texts, all } = await draw({
      ...requests,
      unit: "bytes",
      to: 10_000,
      ticks: [0, 2000, 4000, 6000, 8000, 10_000]
    })
    expect(texts(".ticks code")).toEqual([
      "0",
      "2,000",
      "4,000",
      "6,000",
      "10,000 bytes"
    ])
    expect(all(".ticks i")).toHaveLength(6)
  })

  test("the first and the last tick stay when the ones between them don't fit", async () => {
    const { texts } = await draw({
      ...morning,
      to: "09:50",
      ticks: ["09:00", "09:10", "09:20", "09:30", "09:40", "09:50"],
      moment: { at: "09:25", text: "error" },
      panels: [
        {
          label: "Now",
          lanes: [
            {
              name: "Stock",
              spans: [{ from: "09:00", to: "09:50", text: "runs" }]
            }
          ]
        }
      ]
    })
    expect(texts(".ticks code")).toEqual(["09:00", "09:20", "09:30", "09:50"])
  })

  test("a span from before the scale starts its label at the edge, or after the line", async () => {
    const flush = async (at: string) => {
      const { all } = await draw({
        ...morning,
        ticks: [],
        moment: { at, text: "error" },
        panels: [
          {
            label: "Now",
            lanes: [
              {
                name: "Stock",
                spans: [{ from: "09:00", to: "13:00", text: "keeps running" }]
              }
            ]
          }
        ]
      })
      return all(".span.flush").length
    }
    expect(await flush("12:00")).toBe(1)
    expect(await flush("09:30")).toBe(0)
    expect(await flush("09:00")).toBe(0)
  })

  test("the label of a limit uses the room above the values", async () => {
    const { all } = await draw({
      ...amounts,
      unit: "requests/sec",
      rows: [
        { label: "Before", value: 3000 },
        { label: "After", value: 10_000 }
      ],
      limit: { value: 5000, text: "budget" }
    })
    expect(all(".over.right")).toHaveLength(1)
  })

  test("a label without room in or beside its span stands below it", async () => {
    const spans = [
      { from: 0, to: 900, text: "main work" },
      { from: 940, to: 1000, text: "cleanup handler" }
    ]
    const { texts, share } = await draw({
      ...requests,
      to: 1000,
      panels: [{ label: "Now", lanes: [{ name: "Stock", spans }] }]
    })
    expect(texts(".span")).toEqual(["main work", ""])
    expect(texts(".under > *")).toEqual(["cleanup handler"])
    expect(share(".under > *", "--at")).toEqual([97])
  })

  test("a gap of no length says so", async () => {
    const [panel] = morning.panels
    const { texts } = await draw({
      ...morning,
      panels: [
        {
          ...panel,
          label: "Now",
          lanes: panel?.lanes ?? [],
          gap: { from: "12:00", to: "12:00" }
        }
      ]
    })
    expect(texts(".length")).toEqual(["0 min"])
  })

  test("Amounts draws every bar from zero on one scale", async () => {
    const { texts, share, description } = await draw(amounts)
    expect(share(".bar", "--to")).toEqual([88, 100])
    expect(texts(".lane")).toEqual([
      "880,000 bytes",
      "1,000,000 bytes",
      "0 bytes"
    ])
    // The first value would stand on the limit line, so it moves into its bar.
    expect(texts(".bar")).toEqual(["880,000 bytes", ""])
    expect(share("[data-ev-rule]", "--at")).toEqual([90])
    expect(texts(".over")).toEqual(["warns above 900,000 bytes"])
    expect(description).toContain("Alone: 880,000 bytes, under the line.")
    expect(description).toContain(
      "Beside, before: 1,000,000 bytes (marked), over the line."
    )
  })

  test("a value stays at the end of its bar when the bar is too short to hold it", async () => {
    const { texts, share } = await draw({
      ...amounts,
      rows: [
        { label: "Alone", value: 80 },
        { label: "Beside", value: 1000 }
      ],
      limit: { value: 100, text: "warns above" }
    })
    expect(texts(".beside")).toEqual(["80 bytes", "1,000 bytes"])
    expect(share(".beside", "--at")).toEqual([8, 100])
  })

  test("Layers keeps its order and names what passes between two of them", async () => {
    const { texts, description } = await draw(layers)
    expect(texts(".layers > *")).toEqual([
      "BrowserOrder form",
      "the order",
      "ServerPrice check"
    ])
    expect(texts(".part.new")).toEqual(["Price check"])
    expect(description).toBe(
      "From top to bottom. Browser: Order form. Passed down: the order. Server: Price check (marked)."
    )
  })

  test("Drawing shows the paths and labels of each frame", async () => {
    const { texts, all } = await draw(drawing)
    const svg = all("svg")[0]
    expect(svg?.getAttribute("aria-label")).toBe("The tank is full.")
    expect(svg?.querySelector("path")?.getAttribute("d")).toBe(
      "M80 10V90H220V10"
    )
    expect(texts("svg text")).toEqual(["2 litres"])
  })

  test.each(Object.entries(EXPLANATION_OVERVIEW.figures))(
    "the %s example that the schema command prints compiles",
    async (_, { example }) => {
      await draw(example)
    }
  )
})

/* ---------- FILTERS ---------- */

const span = (from: string | number, to: string | number) => ({
  from,
  to,
  text: "busy"
})
const lane = (...spans: ReadonlyArray<ReturnType<typeof span>>) => [
  { label: "Before", lanes: [{ name: "Stock", spans }] }
]
const [frame] = drawing.frames

describe("input that a page can't show", () => {
  const plain = { heading: "Release", text: "No figure." }
  const cases: ReadonlyArray<readonly [string, unknown, string]> = [
    [
      "a caption without a figure",
      page(steps(1), { sections: [{ ...plain, caption: "Blue is new." }] }),
      "A caption needs a figure."
    ],
    [
      "a page without a figure",
      page(steps(1), { sections: [plain] }),
      "Give at least one section a figure."
    ],
    [
      "a stop before the first step",
      page({
        ...steps(1),
        rows: [{ ...steps(1).rows[0], stop: { after: 0, text: "no" } }]
      }),
      "Stop after one of the 4 steps"
    ],
    [
      "a stop after the last step",
      page({
        ...steps(1),
        rows: [{ ...steps(1).rows[0], stop: { after: 5, text: "no" } }]
      }),
      "Stop after one of the 4 steps"
    ],
    [
      "a time that isn't one",
      page({ ...morning, to: "25:00" }),
      'Write the time of day as HH:MM, not "25:00".'
    ],
    [
      "a time without minutes",
      page({ ...morning, ticks: ["9"] }),
      'Write the time of day as HH:MM, not "9".'
    ],
    [
      "a time of day in another unit",
      page({ ...requests, to: "09:49" }),
      'Write a number of ms, not "09:49".'
    ],
    [
      "a scale that runs backwards",
      page({ ...morning, to: "08:00" }),
      "End the scale after it starts."
    ],
    [
      "ticks out of order",
      page({ ...morning, ticks: ["11:00", "10:00"] }),
      "Put the ticks in order of time."
    ],
    [
      "a moment outside the scale",
      page({ ...morning, moment: { at: "13:01", text: "late" } }),
      "Keep this between from and to."
    ],
    [
      "a span outside the scale",
      page({ ...requests, panels: lane(span(0, 2001)) }),
      "Keep this between from and to."
    ],
    [
      "a span without length",
      page({ ...requests, panels: lane(span(5, 5)) }),
      "End the span after it starts."
    ],
    [
      "spans that overlap",
      page({ ...requests, panels: lane(span(0, 10), span(9, 20)) }),
      "each one after the last has ended"
    ],
    [
      "a gap that runs backwards",
      page({
        ...requests,
        panels: [{ ...lane(span(0, 10))[0], gap: { from: 9, to: 3 } }]
      }),
      "End the gap after it starts."
    ],
    [
      "a scale without an end",
      page({ ...requests, from: -1e308, to: 1e308 }),
      "Use a finite range."
    ],
    [
      "amounts that are all zero",
      page({
        ...amounts,
        rows: amounts.rows.map((row) => ({ ...row, value: 0 }))
      }),
      "Give at least one row a value above zero."
    ],
    [
      "a negative amount",
      page({
        ...amounts,
        rows: amounts.rows.map((row) => ({ ...row, value: -1 }))
      }),
      "greater than or equal to 0"
    ],
    [
      "a fourth version",
      page({
        ...fit(fitState("v1", "v2")),
        states: [fitState("v1", "v2"), fitState("v3", "v4")]
      }),
      "A Fit figure can tell 3 versions apart, and this one has 4."
    ],
    [
      "a newest version that no half has",
      page({
        ...fit(fitState("v1", "v2")),
        newest: "v9",
        states: [fitState("v1", "v2")]
      }),
      "Name a version that one of the halves has."
    ],
    [
      "a last layer that passes something on",
      page({
        ...layers,
        layers: [
          ...layers.layers,
          { name: "Disk", parts: [{ text: "Rows" }], passes: "bytes" }
        ]
      }),
      "Nothing lies below the last layer"
    ],
    [
      "numbered notes in a drawing",
      page({
        ...drawing,
        frames: [
          {
            ...frame,
            drawing: {
              ...frame?.drawing,
              notes: [{ x: 50, y: 50, label: "One", text: "Note" }]
            }
          }
        ]
      }),
      "Leave out the numbered notes."
    ],
    [
      "a label below the drawing",
      page({
        ...drawing,
        height: 80,
        frames: [
          {
            ...frame,
            drawing: {
              ...frame?.drawing,
              labels: [{ x: 50, y: 90, text: "low" }]
            }
          }
        ]
      }),
      "Keep the labels inside the drawing."
    ],
    [
      "an address that could run a script",
      page(steps(1), { source: { ...source(10), url: "javascript:alert(1)" } }),
      "Give the https address of the pull request."
    ],
    [
      "a date that isn't one",
      page(steps(1), { source: { ...source(10), date: "2026-13-01" } }),
      "Write a real date as YYYY-MM-DD."
    ],
    [
      "a day that the month doesn't have",
      page(steps(1), { source: { ...source(10), date: "2026-02-31" } }),
      "Write a real date as YYYY-MM-DD."
    ],
    ["an unknown field", page(steps(1), { subtitle: "No" }), "subtitle"]
  ]

  test.each(cases)("%s", async (_, input, message) => {
    const error = await failure(input)
    expect(error._tag).toBe("SpecDecodeError")
    expect(error.message).toContain(message)
  })
})

describe("words without room", () => {
  const crowded = ["DNS", "TLS", "Waiting for response"].map((text, index) => ({
    from: [0, 15, 30][index] ?? 0,
    to: [15, 30, 1000][index] ?? 0,
    text
  }))
  test.each([
    [
      "short spans that follow each other",
      {
        ...requests,
        to: 1000,
        ticks: [],
        panels: [{ label: "Now", lanes: [{ name: "Stock", spans: crowded }] }]
      },
      'The figure under "Release": "TLS" has no room near its span on a phone.'
    ],
    [
      "an amount that leaves no room for its bar",
      { ...amounts, unit: "milliseconds per request" },
      "is too long to stand beside a bar"
    ],
    [
      "a word that is wider than its step",
      StepsFigureSchema.make({
        rows: [
          {
            label: "Now",
            steps: [
              "Open",
              "Ask www.example.com",
              "Read `compileVisualFile`",
              "Save",
              "Close"
            ].map((text) => ({ text }))
          }
        ]
      }),
      '"www.example.com" is too long for a row with this many steps.'
    ]
  ])("%s", async (_, figure, message) => {
    const error = await failure(page(figure))
    expect(error._tag).toBe("CompileError")
    expect(error.message).toContain(message)
  })
})

/* ---------- PAGE ---------- */

describe("page", () => {
  test("holds everything, runs no script and loads nothing", async () => {
    const { html, warnings, bundleBytes } = await compile(
      page(steps(1), {
        title: "Use <b> & `code`",
        sections: [
          {
            heading: "Release",
            text: "First.\n\nSecond with `v2`.",
            figure: steps(1),
            caption: "Blue is new."
          }
        ],
        evidence: "Nobody has used it yet."
      })
    )
    expect(warnings).toEqual([])
    expect(bundleBytes).toBe(0)
    expect(html).toContain('<body data-mode="standalone">')
    expect(html).toContain("<title>Use &lt;b&gt; &amp; code</title>")
    expect(html).not.toMatch(/<script|\son\w+=/iu)
    expect(html).not.toMatch(/(?:src|srcset|data)="(?!data:)/iu)
    expect(html).not.toMatch(/<link|@import|url\((?!data:)/iu)
    const doc = new new Window().DOMParser().parseFromString(html, "text/html")
    expect(doc.querySelector("h1")?.textContent).toBe("Use <b> & code")
    expect(
      [...doc.querySelectorAll("section p")].map((el) => el.textContent)
    ).toEqual(["First.", "Second with v2."])
    expect(doc.querySelector("figcaption")?.textContent).toBe("Blue is new.")
    expect(doc.querySelector("footer")?.textContent).toBe(
      "Pull request 12 in example/shop, merged on 4 March 2026. Nobody has used it yet."
    )
    expect(doc.querySelector("footer a")?.getAttribute("href")).toBe(
      "https://github.com/example/shop/pull/12"
    )
  })

  test.each([
    ["open", "open since 4 March 2026"],
    ["closed", "closed without a merge on 4 March 2026"]
  ])("the footer of a pull request that is %s", async (state, words) => {
    const { html } = await compile(
      page(steps(1), { source: { ...source(300), state } })
    )
    expect(html).toContain(words)
  })

  test("the footer of a local branch has no link", async () => {
    const branch = BranchSourceSchema.make({
      branch: "feat/check",
      base: "origin/main",
      date: "2026-12-22",
      changed: { core: 20, tests: 0, mechanical: 0 }
    })
    const { html } = await compile(page(steps(1), { source: branch }))
    expect(html).toContain(
      "Branch feat/check, compared with origin/main, last changed on 22 December 2026."
    )
    expect(html).not.toContain("<a ")
  })

  test("t3 mode leaves the background to the host", async () => {
    const { html } = await compile(page(steps(1)), { mode: "t3" })
    expect(html).toContain('<body data-mode="t3">')
    expect(checkStaticHtml(html)).toEqual([])
  })

  test("a script or a handler that is added later fails the static check", async () => {
    const { html } = await compile(page(steps(1)))
    for (const added of ["<script>1</script>", '<p onclick="go()">Go</p>'])
      expect(
        checkStaticHtml(html.replace("</body>", `${added}</body>`)).join("\n")
      ).toContain("an explanation page")
  })

  test("style and title belong to other pages", async () => {
    expect(
      (await failure(page(steps(1)), { style: "nova" })).message
    ).toContain("Omit --style")
    expect((await failure(page(steps(1)), { title: "New" })).message).toContain(
      "omit --title"
    )
  })
})

/* ---------- DEPTH ---------- */

describe("length", () => {
  test("the allowance grows at 61 and 601 lines", () => {
    const small = { sections: 2, words: 320 }
    const middle = { sections: 4, words: 650 }
    const large = { sections: 6, words: 1000 }
    expect([0, 60, 61, 600, 601, 90_000].map(pageAllowance)).toEqual([
      small,
      small,
      middle,
      middle,
      large,
      large
    ])
  })

  const words = (count: number, core: number) =>
    page(steps(1), {
      source: source(core),
      sections: [
        {
          heading: "Release",
          text: Array.from({ length: count }, () => "word").join(" "),
          figure: steps(1)
        }
      ]
    })

  test("counts every word that a reader sees, down to the last one", async () => {
    const over = async (count: number) => {
      const { message } = await failure(words(count, 60))
      expect(message).toContain("60 lines of code changed")
      expect(message).toContain("up to 2 sections and 320 words")
      return Number(/1 section and (\d+) words/u.exec(message)?.[1])
    }
    // Title 5, lead 6, heading 1, figure 1 + 8 + 1, source 9. The limits are free.
    expect(await over(400)).toBe(431)
    expect(await over(290)).toBe(321)
    await compile(words(289, 60))
    await compile(words(400, 61))
  })

  test("limits and evidence are free, however many there are", async () => {
    const full = words(289, 60)
    const { length } = await compile(full)
    expect(length).toBe("1 of 2 sections and 320 of 320 words")
    const limit = {
      claim: "`shop update` & the rest wait, with 3 < 4 halves.",
      text: 'Run`shop check`first – it says "late", and nothing else.'
    }
    const long = await compile({
      explanation: {
        ...full.explanation,
        limits: Array.from({ length: 40 }, () => limit),
        evidence: "Seen on `two` computers & expected on the third."
      }
    })
    expect(long.length).toBe(length)
    expect(long.html.match(/it says/gu)).toHaveLength(40)
  })

  test("the refusal asks for fewer things and keeps the risks", async () => {
    const { message } = await failure(words(400, 60))
    expect(message).toContain("never cut a risk")
  })

  test("counts sections", async () => {
    const sections = Array.from({ length: 3 }, () => ({
      heading: "Release",
      text: "One figure.",
      figure: steps(1)
    }))
    const { message } = await failure(
      page(steps(1), { sections, source: source(60) })
    )
    expect(message).toContain("It has 3 sections")
    await compile(page(steps(1), { sections, source: source(61) }))
  })
})

/* ---------- IMAGES ---------- */

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const inFolder = async (use: (dir: string) => Promise<void>) => {
  const dir = await mkdtemp(join(tmpdir(), "ev-explanation-"))
  await use(dir)
}

describe("images", () => {
  test("a file is embedded, by what it holds and not by its name", () =>
    inFolder(async (dir) => {
      const files = {
        "screen.jpg": ["image/png", PIXEL],
        "photo.png": ["image/jpeg", Buffer.from("ffd8ffe000104a464946", "hex")],
        "drawn.png": ["image/webp", Buffer.from("RIFF\0\0\0\0WEBPVP8 ")]
      } as const
      for (const [name, [type, bytes]] of Object.entries(files)) {
        await writeFile(join(dir, name), bytes)
        const { html } = await compile(page(views(name)), { baseDir: dir })
        expect(html).toContain(
          `<img src="data:${type};base64,${bytes.toString("base64")}" alt="The order form">`
        )
        expect(checkStaticHtml(html)).toEqual([])
      }
    }))

  test("the lines of a program are text", async () => {
    const { texts } = await draw(
      ViewsFigureSchema.make({
        arrange: "beside",
        views: views("screen.png").views.slice(0, 1)
      })
    )
    expect(texts(".output > *")).toEqual(["$ shop <update>", "waiting"])
    expect(texts(".output .new")).toEqual(["waiting"])
  })

  test("the path starts from the folder of the input file", () =>
    inFolder(async (dir) => {
      await writeFile(join(dir, "screen.png"), PIXEL)
      const input = join(dir, "page.json")
      await writeFile(input, JSON.stringify(page(views("screen.png"))))
      const output = join(dir, "page.html")
      await Effect.runPromise(compileVisualFile(input, output))
      expect(await readFile(output, "utf8")).toContain(PIXEL.toString("base64"))
    }))

  test("a missing, large, foreign or outside image is refused", () =>
    inFolder(async (dir) => {
      await writeFile(join(dir, "text.png"), "GIF89a or a text")
      await writeFile(
        join(dir, "large.png"),
        Buffer.concat([PIXEL, Buffer.alloc(2_000_000)])
      )
      for (const [image, message] of [
        ["none.png", "isn't a file"],
        [".", "isn't a file"],
        ["text.png", "isn't a PNG, JPEG or WebP file"],
        ["large.png", "takes up to 2000000"],
        ["https://example.com/a.png", "loads nothing from outside"],
        ["//example.com/a.png", "loads nothing from outside"]
      ] as const) {
        const error = await failure(page(views(image)), { baseDir: dir })
        expect(error._tag).toBe("CompileError")
        expect(error.message).toContain(message)
      }
      expect((await failure(page(views("screen.png")))).message).toContain(
        "Pass baseDir"
      )
    }))
})

test.each(EXAMPLES)("the %s example compiles", (_, input) =>
  inFolder(async (dir) => {
    for (const mode of ["standalone", "t3"] as const) {
      const { html, warnings } = await Effect.runPromise(
        compileVisualFile(input, join(dir, "page.html"), { mode })
      )
      expect(warnings).toEqual([])
      expect(checkStaticHtml(html)).toEqual([])
    }
  })
)
