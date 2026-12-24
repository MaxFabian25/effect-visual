#!/usr/bin/env bun
/**
 * Fills the figures of an explanation with random words and values, and checks the pages in a browser. Each page has
 * one figure of every kind except `Drawing`, whose shapes are free.
 * Run `bun run test:random -- SEED PAGES`. The same seed gives the same pages.
 */
import { mkdtemp, rename, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { Console, Effect, Option } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import "./run-folder.js"
import {
  AmountsFigureSchema,
  BranchSourceSchema,
  FitFigureSchema,
  LayersFigureSchema,
  StepsFigureSchema,
  TimelineFigureSchema,
  ViewsFigureSchema
} from "../src/schema/explanation.js"
import { withoutRoom } from "../src/core/explanationFigures.js"
import type { ExplanationFigure } from "../src/schema/explanation.js"

/** Most kinds take one or two tries. A kind that takes this many is refused for a reason that has to be found. */
const MOST_TRIES = 100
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

  return { timeline, amounts, steps, fit, layers, views }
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
  const kinds = Object.entries(figuresFrom(generator(seed)))
  const files: Array<string> = []
  let refused = 0

  /** Tries until the schema takes a figure and its words have room. A figure that can’t be drawn has to fail later. */
  const accepted = Effect.fnUntraced(function* (
    kind: string,
    make: () => ExplanationFigure
  ) {
    for (let tries = 0; tries < MOST_TRIES; tries++) {
      const figure = yield* Effect.try({ try: make, catch: String }).pipe(
        Effect.filterOrFail(
          (made) => withoutRoom(made) === undefined,
          () => "Its words have no room."
        ),
        Effect.option
      )
      if (Option.isSome(figure)) return figure.value
      refused += 1
    }
    return yield* Effect.fail(
      `${String(MOST_TRIES)} figures of the kind "${kind}" were refused.`
    )
  })

  for (let index = 0; index < pages; index++) {
    const input = page(
      yield* Effect.forEach(kinds, ([kind, make]) => accepted(kind, make), {
        concurrency: 1
      })
    )
    const file = join(folder, `random-${String(seed)}-${String(index)}`)
    // The input is saved first, so that it is there when the page can’t be drawn.
    yield* Effect.promise(() =>
      writeFile(`${file}.json`, JSON.stringify(input, null, 2))
    )
    const { html } = yield* compileVisualDocument(input).pipe(
      Effect.mapError(({ message }) => `${file}.json: ${message}`)
    )
    yield* Effect.promise(() => writeFile(`${file}.html`, html))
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
  if (broken.length > 0)
    return yield* Effect.fail(
      broken
        .map(({ file, issues }) => `${file}\n  ${issues.join("\n  ")}`)
        .join("\n")
    )
  yield* Console.log(
    `PASS: seed ${String(seed)}, ${String(pages)} pages with ${String(kinds.length)} figures each, ${String(refused)} inputs refused.`
  )
})

const [seed = 1, pages = 10] = process.argv.slice(2).map(Number)
if (!Number.isInteger(seed) || !Number.isInteger(pages) || pages < 1) {
  console.error("Usage: bun run test:random -- SEED PAGES")
  process.exitCode = 1
} else {
  const folder = await mkdtemp(join(tmpdir(), "ev-random-"))
  const kept = join(dirname(tmpdir()), basename(folder))
  process.exitCode = await Effect.runPromise(
    main(seed, pages, folder).pipe(
      Effect.as(0),
      Effect.catch((problem) =>
        // A failed run keeps its pages, so that somebody can open them.
        Effect.promise(() => rename(folder, kept)).pipe(
          Effect.andThen(
            Console.error(
              `${problem.replaceAll(folder, kept)}\nFAIL: seed ${String(seed)}. Its pages are in ${kept}`
            )
          ),
          Effect.as(1)
        )
      )
    )
  )
}
