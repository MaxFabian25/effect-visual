import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Predicate } from "effect"
import { BrakingSchema } from "../src/models/braking.js"
import { GearsSchema } from "../src/models/gears.js"
import { LookupSchema } from "../src/models/lookup.js"
import { SavingsSchema } from "../src/models/savings.js"
import { ThresholdSchema } from "../src/models/threshold.js"
import { TimeoutSchema } from "../src/models/timeout.js"
import { WingSchema } from "../src/models/wing.js"
import { illustrate } from "../src/models/index.js"
import {
  compileVisualDocument,
  safeJsonForScript
} from "../src/compiler/build.js"
import {
  checkBrowserHtml,
  checkHtmlFile,
  checkStaticHtml
} from "../src/compiler/check.js"

const road = {
  model: BrakingSchema.make({
    startsKmh: [72, 90],
    reactionS: 1,
    brakingMps2: 10
  })
}
const counter = { model: TimeoutSchema.make({ initial: 5, add: 2 }) }

const tanks = ThresholdSchema.make({
  question: "Can the tanks hold enough water?",
  unit: "L",
  direction: "atLeast",
  limit: 0.3,
  cases: [
    { label: "Tank A", value: 0 },
    { label: "Tank B", value: 0.4 }
  ],
  date: "18 December 2026",
  source: "Illustrative tanks",
  limits: "Both start empty."
})

test("the input and the generated document embed author text as data", async () => {
  const question = "</script><p>Above the limit?</p>"
  const { html, doc } = await Effect.runPromise(
    compileVisualDocument({ model: { ...tanks, question } })
  )
  if (!doc) throw new Error("Missing document")
  expect(doc.title).toBe(question)
  expect(html).not.toContain(question)
  expect(checkStaticHtml(html)).toEqual([])
})

test.skipIf(Bun.which("agent-browser") === null)(
  "drawings stay readable on a shared page, including ties and changed inputs",
  async () => {
    const sources = [
      road.model,
      BrakingSchema.make({ ...road.model, startsKmh: [72, 81] }),
      BrakingSchema.make({ ...road.model, startsKmh: [72, 72] }),
      BrakingSchema.make({ ...road.model, startsKmh: [36, 90] }),
      counter.model,
      SavingsSchema.make({ yearly: 100, lump: 420, ratePercent: 10 }),
      SavingsSchema.make({ yearly: 100, lump: 400, ratePercent: 0 }),
      LookupSchema.make({ target: "Peach" }),
      GearsSchema.make({
        driverTeeth: 20,
        drivenTeeth: 40,
        inputRpm: 120,
        inputTorqueNm: 2
      }),
      WingSchema.make({ angleDeg: -8 }),
      tanks
    ]
    const docs = await Effect.runPromise(
      Effect.forEach(sources, (model) => compileVisualDocument({ model }), {
        concurrency: 1
      })
    )
    for (const { html } of docs) expect(checkStaticHtml(html)).toEqual([])
    const gallery = await Effect.runPromise(
      compileVisualDocument({
        title: "Examples",
        blocks: docs.flatMap(({ doc }) => doc?.blocks ?? [])
      })
    )
    const dir = await mkdtemp(join(tmpdir(), "ev-models-"))
    try {
      const file = join(dir, "examples.html")
      await writeFile(file, gallery.html)
      expect(
        await Effect.runPromise(checkHtmlFile(file, { browser: true }))
      ).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60000
)

test.skipIf(Bun.which("agent-browser") === null)(
  "check the visible and accessible retry counts, comparisons and measured bars for every policy",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "ev-retry-"))
    try {
      const file = join(dir, "retry.html")
      const audit = async (html: string) => {
        await writeFile(file, html)
        return Effect.runPromise(checkHtmlFile(file, { browser: true }))
      }
      const clean = await Effect.runPromise(
        compileVisualDocument({
          model: TimeoutSchema.make({ initial: 0, add: 999 })
        })
      )
      expect(await audit(clean.html)).toEqual([])
      const { html } = await Effect.runPromise(compileVisualDocument(counter))
      const damaged = html.replace(
        "</body>",
        `<script>
          const corrupt = () => {
            const selected = document.querySelector('[role=radio][aria-checked=true]')?.textContent;
            const row = document.querySelector('.ev-bar-row[data-category="Lost reply"]');
            if (!row) return;
            const legend = document.querySelector('.ev-legend-item');
            const readout = document.querySelector('.ev-chart-readout output');
            if (selected === 'No record' && legend.textContent === 'Intended result: 7')
              legend.lastChild.nodeValue = 'Intended result: 9';
            if (selected === 'Same ID' && readout.textContent === 'Select a row to compare with 7.')
              readout.textContent = 'Select a row to compare with 9.';
            if (selected === 'New ID' && readout.textContent.startsWith('Lost reply vs 7:'))
              readout.textContent = 'Lost reply vs 9: At timeout 2 below · After retry matches';
            if (selected === 'No record') {
              const result = document.querySelectorAll('.ev-result dd')[1];
              if (result.textContent === '9') result.textContent = '7';
            }
            if (selected === 'Same ID') row.setAttribute('aria-label', 'Lost reply: At timeout 7 · After retry 9');
            if (selected === 'New ID') row.querySelector('svg:last-of-type rect').style.width = '40%';
          };
          new MutationObserver(corrupt).observe(document.body, {
            subtree: true, childList: true, attributes: true, attributeFilter: ['aria-checked']
          });
          corrupt();
        </script></body>`
      )
      const issues = await audit(damaged)
      for (const reason of [
        'Retry "No record": incorrect target',
        'Retry "Same ID": incorrect comparison',
        'Retry "New ID": incorrect comparison',
        'Retry "No record": incorrect result',
        'Retry "Same ID": incorrect description',
        'Retry "New ID": incorrect bar'
      ]) {
        expect(
          issues.filter((issue) => issue.includes(reason)),
          issues.join("\n")
        ).toHaveLength(4)
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60_000
)

test.skipIf(Bun.which("agent-browser") === null)(
  "retry bars share one scale and align within each column after resizing",
  async () => {
    const { html } = await Effect.runPromise(compileVisualDocument(counter))
    const dir = await mkdtemp(join(tmpdir(), "ev-retry-scale-"))
    try {
      const file = join(dir, "retry.html")
      const styled = async (css: string) => {
        await writeFile(file, html.replace("</style>", `${css}</style>`))
        return Effect.runPromise(checkBrowserHtml(file))
      }
      expect(await styled(".ev-bar-row svg { width: 40%; }")).toEqual([])
      const reply = '.ev-bar-row[data-category="Lost reply"] svg:last-of-type'
      for (const css of [
        `${reply} { width: 40%; }`,
        ".ev-bar-row svg:last-of-type { width: 40%; }",
        `${reply} { transform: translateX(-8px); }`,
        `${reply} rect { fill: transparent; }`
      ]) {
        const faults = await styled(css)
        for (const policy of ["No record", "Same ID", "New ID"]) {
          const reason = `Retry "${policy}": incorrect bar for Lost reply`
          const matches = faults.filter((issue) => issue.includes(reason))
          expect(matches, `${css} ${reason}`).toHaveLength(4)
        }
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60_000
)

test.skipIf(Bun.which("agent-browser") === null)(
  "retry names, bars, values and headings stay in their own row and column",
  async () => {
    const { html } = await Effect.runPromise(compileVisualDocument(counter))
    const dir = await mkdtemp(join(tmpdir(), "ev-retry-place-"))
    try {
      const file = join(dir, "retry.html")
      const row = (part: string) =>
        `.ev-bar-row { height: 80px; }
         .ev-bar-row:nth-of-type(1) ${part} { transform: translateY(80px); }
         .ev-bar-row:nth-of-type(2) ${part} { transform: translateY(-80px); }`
      for (const [css, reason] of [
        [row("svg:last-of-type"), "place of Lost reply"],
        [row(".ev-measure:last-of-type"), "place of Lost reply"],
        [row(".ev-category"), "place of Lost reply"],
        [
          `.ev-bars-head > :first-child { grid-area: 1 / 4 / auto / span 2; }
           .ev-paired .ev-bars-head > :nth-child(2) { grid-area: 1 / 2 / auto / span 2; }`,
          "place of Lost reply"
        ],
        [".ev-target { stroke: transparent; }", "marker for Lost reply"],
        [
          ".ev-bar-row .ev-measure { color: transparent; }",
          'transparent text "9"'
        ]
      ] as const) {
        await writeFile(file, html.replace("</style>", `${css}</style>`))
        const faults = await Effect.runPromise(checkBrowserHtml(file))
        expect(
          new Set(
            faults
              .filter((issue) => issue.includes(reason))
              .map((issue) => issue.split("]")[0])
          ).size,
          `${css}\n${faults.join("\n")}`
        ).toBe(4)
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60_000
)

test("a page changed after it was compiled fails, whatever the change", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ev-altered-"))
  try {
    const file = join(dir, "page.html")
    const check = async (html: string) => {
      await writeFile(file, html)
      return Effect.runPromise(checkHtmlFile(file))
    }
    for (const spec of [road, counter]) {
      for (const options of [
        { mode: "t3" },
        { mode: "standalone", style: "vega" }
      ] as const) {
        const { html } = await Effect.runPromise(
          compileVisualDocument(spec, options)
        )
        expect(await check(html)).toEqual([])
        for (const [from, to] of [
          [
            "</style>",
            '.ev-measure:last-child::after, .ev-equation::after { content: "0"; }</style>'
          ],
          [
            "</body>",
            "<script>document.body.style.direction = 'rtl'</script></body>"
          ],
          ["</script></body>", ";0</script></body>"],
          ["</body>", "<p>Both stop in time.</p></body>"]
        ] as const) {
          expect(html).toContain(from)
          expect(await check(html.replace(from, to))).toEqual([
            "The page differs from what this compiler builds from its saved model. Recompile the source."
          ])
        }
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("a drawing stays the same on a machine whose sine and cosine differ in the last digit", () => {
  const teeth = Array.from({ length: 37 }, (_, i) => i + 12)
  const angles = Array.from({ length: 17 }, (_, i) => i - 8)
  const models = [
    ...teeth.map((drivenTeeth) =>
      GearsSchema.make({
        driverTeeth: 20,
        drivenTeeth,
        inputRpm: 120,
        inputTorqueNm: 2
      })
    ),
    ...angles.map((angleDeg) => WingSchema.make({ angleDeg }))
  ]
  const draw = () =>
    models.map((model) => JSON.stringify(illustrate({ model })))
  const here = draw()
  const { cos, sin } = Math
  try {
    for (const nudge of [1 + Number.EPSILON, 1 - Number.EPSILON]) {
      Math.cos = (x) => cos(x) * nudge
      Math.sin = (x) => sin(x) * nudge
      expect(draw()).toEqual(here)
    }
  } finally {
    Math.cos = cos
    Math.sin = sin
  }
})

test("a page with half an emoji in its text passes its own check", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ev-emoji-"))
  try {
    const file = join(dir, "page.html")
    const { html } = await Effect.runPromise(
      compileVisualDocument({ model: { ...tanks, question: "Which \ud83d?" } })
    )
    await writeFile(file, html)
    expect(await Effect.runPromise(checkHtmlFile(file))).toEqual([])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("recheck the saved output against the original inputs, including the optional trial", async () => {
  for (const mode of ["t3", "standalone"] as const) {
    for (const spec of [road, counter]) {
      const { html, doc } = await Effect.runPromise(
        compileVisualDocument(spec, { mode })
      )
      if (!doc) throw new Error("Missing document")
      expect(checkStaticHtml(html)).toEqual([])
      expect(doc.mode).toBe(mode)
      expect(doc.blocks[0]?._tag).toBe("Figure")
      const replace = (change: object) => {
        const broken = html.replace(safeJsonForScript(doc), () =>
          safeJsonForScript({ ...doc, ...change })
        )
        expect(broken).not.toBe(html)
        expect(checkStaticHtml(broken).join("\n")).toContain("model")
      }
      replace({ context: { ...doc.context, conclusion: "At the same point." } })
      replace({ title: "Why is this different?" })
      const source = safeJsonForScript(spec)
      const script = `<script id="ev-model-json" type="application/json">${source}</script>`
      expect(html).toContain(script)
      for (const broken of [
        html.replace(script, ""),
        html.replace(source, "{}"),
        html.replace(
          source,
          safeJsonForScript(spec === counter ? road : counter)
        )
      ])
        expect(checkStaticHtml(broken).join("\n")).toContain("model")
      if (spec === counter) {
        expect(doc.blocks.some(Predicate.isTagged("Playground"))).toBe(true)
        replace({ blocks: doc.blocks.filter(Predicate.isTagged("Figure")) })
      }
      for (const change of [
        { caption: "Wrong case." },
        { equation: "5 + 2 = 9" },
        { drawing: { alt: "Missing", paths: [{ d: "M10 10H20" }] } }
      ])
        replace({
          blocks: doc.blocks.map((b) =>
            Predicate.isTagged(b, "Figure")
              ? {
                  ...b,
                  frames: b.frames.map((frame) => ({ ...frame, ...change }))
                }
              : b
          )
        })
    }
  }
})

test("a model can’t be combined with independent answers or an unrecognized unit", async () => {
  const error = await Effect.runPromise(
    Effect.flip(compileVisualDocument(road, { title: "Overridden" }))
  )
  expect(error._tag).toBe("CompileError")
  for (const input of [
    { ...road, blocks: [] },
    { ...counter, title: "Add five" },
    { model: { ...road.model, reactionMs: 1000 } },
    { model: { ...counter.model, add: -2 } },
    { model: {} }
  ]) {
    const error = await Effect.runPromise(
      Effect.flip(compileVisualDocument(input))
    )
    expect(error._tag).toBe("SpecDecodeError")
  }
})
