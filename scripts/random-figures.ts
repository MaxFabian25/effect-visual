#!/usr/bin/env bun
/**
 * Fills every kind of explanation figure with random words and values, and checks the pages in a browser.
 * Run `bun run test:random -- SEED PAGES`. The same seed gives the same pages.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Console, Effect, Option } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import {
  AmountsFigureSchema,
  BranchSourceSchema,
  FitFigureSchema,
  LayersFigureSchema,
  StepsFigureSchema,
  TimelineFigureSchema,
  ViewsFigureSchema
} from "../src/schema/explanation.js"
import type { ExplanationFigure } from "../src/schema/explanation.js"

const FIGURES_PER_PAGE = 6
/** About 3 inputs per page are refused. Many more mean that the schema or the compiler refuses good ones. */
const MOST_REFUSED = 30
/** A page of figures takes most of its time in the browser. */
const BROWSERS = 2

/** The mulberry32 generator, because `Math.random` takes no seed. */
const generator = (seed: number) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

/** Long names in code, wide and narrow letters, hyphens, accents, quotes and very short words. */
const WORDS = [
  "`packages/server/src/http/middleware/auth.ts`",
  "`validateExplanationInput`",
  "`www.maximum.com`",
  "`v2.14.0`",
  "server-rendered",
  "acknowledgement",
  "Copenhagen",
  "NETWORK",
  "Checkout",
  "confirmation",
  "maximum",
  "minimum",
  "illiterate",
  "naïve",
  "“quoted”",
  "MMM",
  "12%",
  "worker",
  "timeout",
  "arrives",
  "runs",
  "own",
  "till",
  "is",
  "a",
  "–"
] as const
const VERSIONS = ["v1", "v2.14.0", "v2.14.0-release-candidate"] as const

const figuresFrom = (random: () => number) => {
  const int = (low: number, high: number) =>
    low + Math.floor(random() * (high - low + 1))
  const chance = (share: number) => random() < share
  const pick = <T>(list: readonly [T, ...ReadonlyArray<T>]): T =>
    list[int(0, list.length - 1)] ?? list[0]
  const times = <T>(low: number, high: number, make: () => T) =>
    Array.from({ length: int(low, high) }, make)
  const text = (low: number, high = low) =>
    times(low, high, () => pick(WORDS)).join(" ")
  const mark = () => (chance(0.3) ? { mark: true } : {})

  const timeline = () => {
    const isClock = chance(0.5)
    const range = isClock ? pick([50, 120, 400]) : pick([100, 1000, 12_000])
    const start = isClock ? 540 : pick([0, 0, 100])
    const at = (share: number) => {
      const value = start + Math.round(share * range)
      if (!isClock) return value
      const two = (part: number) => String(part).padStart(2, "0")
      return `${two(Math.floor(value / 60))}:${two(value % 60)}`
    }
    const spans = () => {
      let from = chance(0.5) ? 0 : random() * 0.4
      return times(1, 3, () => {
        const to = Math.min(1, from + 0.03 + random() * 0.6)
        const span = { from: at(from), to: at(to), text: text(1, 2), ...mark() }
        from = chance(0.5) ? to : to + random() * 0.3
        return span
      })
    }
    const gap = random() * 0.6
    const ticks = int(1, 6)
    return TimelineFigureSchema.make({
      unit: isClock ? "clock" : pick(["ms", "bytes", "requests"]),
      from: at(0),
      to: at(1),
      ticks: Array.from({ length: ticks + 1 }, (_, i) => at(i / ticks)),
      ...(chance(0.8)
        ? {
            // The two ends of a scale are where labels and lines meet most often.
            moment: {
              at: at(pick([0, 1, random(), random()])),
              text: text(1, 4)
            }
          }
        : {}),
      panels: times(1, 2, () => ({
        label: text(2),
        lanes: times(1, 3, () => ({ name: text(1, 4), spans: spans() })),
        ...(chance(0.5)
          ? { gap: { from: at(gap), to: at(gap + 0.05 + random() * 0.3) } }
          : {})
      }))
    })
  }

  const amounts = () => {
    const largest = pick([5, 100, 12_000, 500_000, 1_000_000_000])
    const value = () => Math.round(random() * largest) || 1
    return AmountsFigureSchema.make({
      unit: pick(["%", "ms", "bytes", "requests", "requests/sec", "h"]),
      rows: times(2, 5, () => ({
        label: text(1, 5),
        value: chance(0.1) ? 0 : value(),
        ...(chance(0.3) ? { note: text(1, 3) } : {}),
        ...mark()
      })),
      ...(chance(0.8) ? { limit: { value: value(), text: text(1, 3) } } : {})
    })
  }

  const steps = () =>
    StepsFigureSchema.make({
      rows: times(1, 3, () => {
        const row = times(2, 6, () => ({ text: text(1, 5), ...mark() }))
        const stop = { after: int(1, row.length), text: text(1, 5) }
        return { label: text(2), steps: row, ...(chance(0.5) ? { stop } : {}) }
      })
    })

  const fit = () => {
    const half = () => ({ name: text(1, 5), version: pick(VERSIONS) })
    return FitFigureSchema.make({
      left: text(2),
      right: text(2),
      newest: pick(VERSIONS),
      states: times(1, 4, () => ({
        when: pick(["09:19", "Before", "After the release"]),
        note: text(1, 4),
        left: half(),
        right: half()
      }))
    })
  }

  const layers = () =>
    LayersFigureSchema.make({
      layers: times(2, 5, () => ({
        name: text(1, 4),
        parts: times(1, 4, () => ({ text: text(1, 3), ...mark() })),
        ...(chance(0.3) ? { passes: text(3) } : {})
      }))
    })

  const views = () =>
    ViewsFigureSchema.make({
      arrange: pick(["beside", "stacked"]),
      views: times(1, 3, () => ({
        label: text(1, 3),
        lines: times(1, 4, () => ({ text: text(1, 6), ...mark() }))
      }))
    })

  // A Timeline has the most labels that can meet.
  return () => pick([timeline, timeline, amounts, steps, fit, layers, views])()
}

const page = (figures: ReadonlyArray<ExplanationFigure>) => ({
  explanation: {
    title: "Random figures",
    lead: "Every label can be read.",
    source: BranchSourceSchema.make({
      branch: "random",
      base: "origin/main",
      date: "2026-03-04",
      changed: { core: 5000, tests: 0, mechanical: 0 }
    }),
    sections: figures.map((figure) => ({
      heading: "Labels",
      text: "One figure.",
      figure,
      caption: `See ${WORDS[0]}, at \`15 ms\`.`
    })),
    limits: [{ claim: "None.", text: "This page tests its figures." }]
  }
})

const main = Effect.fn("randomFigures")(function* (
  seed: number,
  pages: number,
  folder: string
) {
  const next = figuresFrom(generator(seed))
  const files: Array<string> = []
  let refused = 0
  for (let index = 0; index < pages; index++) {
    // The schema refuses some of these figures, and the compiler those whose words have no room.
    const figures: Array<ExplanationFigure> = []
    while (figures.length < FIGURES_PER_PAGE) {
      const figure = yield* Effect.try({ try: next, catch: String }).pipe(
        Effect.tap((made) => compileVisualDocument(page([made]))),
        Effect.option
      )
      if (Option.isSome(figure)) figures.push(figure.value)
      else refused += 1
      if (refused > MOST_REFUSED * pages) {
        yield* Console.error("FAIL: almost every input is refused.")
        return false
      }
    }
    const file = join(folder, `random-${String(seed)}-${String(index)}`)
    const { html } = yield* compileVisualDocument(page(figures))
    yield* Effect.promise(() =>
      Promise.all([
        writeFile(`${file}.html`, html),
        writeFile(`${file}.json`, JSON.stringify(page(figures), null, 2))
      ])
    )
    files.push(`${file}.html`)
  }

  const results = yield* Effect.forEach(
    files,
    (file) =>
      checkHtmlFile(file, { browser: true }).pipe(
        Effect.map((issues) => ({ file, issues }))
      ),
    { concurrency: BROWSERS }
  )
  const broken = results.filter(({ issues }) => issues.length > 0)
  for (const { file, issues } of broken)
    yield* Console.error(`${file}\n  ${issues.join("\n  ")}`)
  yield* Console.log(
    `${broken.length === 0 ? "PASS" : "FAIL"}: seed ${String(seed)}, ${String(pages * FIGURES_PER_PAGE)} figures, ${String(broken.length)} of ${String(pages)} pages with an issue, ${String(refused)} inputs refused.`
  )
  return broken.length === 0
})

const [seed = 1, pages = 10] = process.argv.slice(2).map(Number)
if (!Number.isInteger(seed) || !Number.isInteger(pages) || pages < 1) {
  console.error("Usage: bun run test:random -- SEED PAGES")
  process.exitCode = 1
} else {
  const folder = await mkdtemp(join(tmpdir(), "ev-random-"))
  const passed = await Effect.runPromise(main(seed, pages, folder))
  // A broken page and its input stay, so that somebody can open them.
  if (passed) await rm(folder, { recursive: true, force: true })
  process.exitCode = passed ? 0 : 1
}
