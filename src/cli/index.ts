#!/usr/bin/env bun
import { mkdir, readdir, writeFile } from "node:fs/promises"
import * as path from "node:path"
import { Clock, Console, Effect, Schema } from "effect"
import { compileVisualDocument, compileVisualFile } from "../compiler/build.js"
import type { CompileOptions } from "../compiler/build.js"
import { checkHtmlFile, checkStaticHtml } from "../compiler/check.js"
import { fetchGithubPr, fetchLocalBranch } from "../compiler/prLoader.js"
import { describeAllowance } from "../core/explanation.js"
import { explanationStarter, workbenchDocument } from "../core/pullRequest.js"
import { CheckFailureError, CliUsageError, CompileError } from "../errors.js"
import type { VisualError } from "../errors.js"
import { BrakingSchema } from "../models/braking.js"
import { RenderModeSchema, ThemeStyleSchema } from "../schema/common.js"
import type { RenderMode, ThemeStyle } from "../schema/common.js"
import { EXPLANATION_OVERVIEW } from "./explanationOverview.js"

const decodeThemeStyle = Schema.decodeUnknownSync(ThemeStyleSchema, {
  onExcessProperty: "error"
})

const decodeRenderMode = Schema.decodeUnknownSync(RenderModeSchema, {
  onExcessProperty: "error"
})

const HELP_TEXT = `effect-visual — Effect 4 compiler for visual explanations and pull request pages

Usage:
  effect-visual compile --input <spec.json> --output <out.html> [--style nova|vega|maia] [--mode t3|standalone] [--title "..."] [--check]
  effect-visual pr (--pr <num|url> [--repo owner/repo] | --local [--base origin/main]) [--cwd .] --out-spec <spec.json>
  effect-visual pr ... --out-spec <spec.json> --workbench [--compile <out.html>] [--style nova|vega|maia] [--mode t3|standalone]
  effect-visual check <file.html...> [--browser]
  effect-visual check <file.html> --shots <folder>
  effect-visual schema [explanation|model|document|blocks]
  effect-visual --help | -h

Explain a pull request:
  1. pr writes a starter { "explanation": {...} } with the facts filled in, and prints how long the page may be.
  2. Replace its title, and write its lead, sections and limits. schema explanation shows an example of each figure.
  3. compile makes the page. It takes no --style or --title, and it is standalone unless you pass --mode t3.
  4. check --shots runs the browser check and saves the page at 390 and 728 px, in light and dark, and as a PDF.
  With --workbench, pr writes the interactive page with every changed file and its diff instead.
`

const SCHEMA_OVERVIEW = {
  explanation: EXPLANATION_OVERVIEW,
  model: {
    usage:
      "Instead of a document, supply { model: { _tag, ...inputs } }. Set --mode and --style on the command line.",
    example: {
      model: BrakingSchema.make({
        startsKmh: [72, 90],
        reactionS: 1,
        brakingMps2: 10
      })
    },
    Braking:
      "startsKmh: two integers 10–200, reactionS: 0–5, brakingMps2: 1–15. Use at most two decimal places for time and deceleration.",
    Timeout: "initial: 0–999, add: 1–999 (whole counts).",
    Savings:
      "yearly: 1–9999 USD, lump: 1–39999 USD at year two, ratePercent: 0–20 per year (whole numbers).",
    Lookup: "target: a capitalised name of 2–15 ASCII letters, e.g. Peach.",
    Wing: "angleDeg: integer from −8 to 8.",
    Gears:
      "driverTeeth and drivenTeeth: 12–48, inputRpm: 1–1000, inputTorqueNm: 1–40 (whole numbers).",
    Threshold:
      "question, source, date, limits, direction (atLeast or atMost), unit (up to 6 characters), positive limit, cases: two { label (distinct, up to 12 characters), value }. Use 0–999999 with up to 3 decimal places."
  },
  document: {
    title: "string (required)",
    subtitle: "string (optional)",
    context:
      "Optional { source, date, conclusion, limits } (nonblank strings). Use the title for the question.",
    style: "nova | vega | maia (optional, default: nova)",
    mode: "t3 | standalone (optional, default: t3)",
    blocks: "Array<VisualBlock> (required)"
  },
  blocks: [
    {
      tag: "Figure",
      description:
        "Show every step in sequence or compare parallel frames. Supply title, layout (sequence or parallel), height (80 to 400) and frames. Each frame has a label, a caption and a drawing, an equation or both. Drawings use alt text, SVG paths on a shared 320-unit width, optional labels and numbered notes.",
      measurements:
        "Optional drawing.scale { left, right, min, max, unit } maps horizontal coordinates to values. Give each measured path a measure { name, unit, left?, right? } with at least one edge in that unit."
    },
    {
      tag: "Graph",
      description:
        "Directed node/edge architecture or dependency graph with pan/zoom and blast-radius focus"
    },
    {
      tag: "Sequence",
      description:
        "Actor-to-actor sequence diagram with sync, async, return, self, and note steps"
    },
    {
      tag: "Fsm",
      description:
        "Interactive finite state machine simulator with guards, actions, and trace"
    },
    {
      tag: "Chart",
      description:
        'Bar, hbar, grouped, stacked, line, area, waterfall or sparkline. Use null for gaps and xScale: "time" with increasing YYYY-MM-DD dates on trends.'
    },
    {
      tag: "Playground",
      description:
        "Range, Toggle and Select controls, formula outputs, feedback, linked chart and optional decision { cost, costUnit, budget, result, resultUnit, target, assumption? } comparing presets"
    },
    {
      tag: "Compare",
      description:
        "Before/after metrics. Percentage rows use percentage points, with optional showRelativeChange. Set higherIsBetter to interpret direction."
    },
    {
      tag: "Rates",
      description:
        "Proportions from counted rows. Pool only disjoint populations."
    },
    {
      tag: "Scatter",
      description:
        "Numeric x and y with optional labelled uncertainty intervals."
    },
    {
      tag: "Connected",
      description: "Paired observations connected on one scale."
    },
    {
      tag: "Requests",
      description: "Request start and end times on a shared clock."
    },
    {
      tag: "Linked",
      description: "Charts sharing one selection across metrics."
    },
    {
      tag: "Illustration",
      description:
        "Follow an object through repositories, files, screens or databases."
    },
    {
      tag: "Flow",
      description: "Two-column Sankey with ribbons weighted by quantity."
    },
    {
      tag: "Map",
      description: "Geographic locations and local polygon outlines."
    },
    {
      tag: "Variants",
      description: "Select and edit interface proposals side by side."
    },
    {
      tag: "Simulation",
      description:
        "Rotate, tilt and scrub a 3D orbital or constant-acceleration model."
    },
    {
      tag: "Stepper",
      description:
        "Step-by-step code walkthrough with syntax highlighting and callouts"
    },
    {
      tag: "Panel",
      description:
        "Structured prose, badges, code, callout, and interactive checklist panel"
    },
    {
      tag: "PrWorkbench",
      description:
        "Interactive PR review workbench with import graph, categorized files, split/unified diffs, and comments"
    }
  ]
}

const parseStyleFlag = (
  raw: string
): Effect.Effect<ThemeStyle, CliUsageError> =>
  Effect.try({
    try: () => decodeThemeStyle(raw),
    catch: () =>
      new CliUsageError({
        message: `Invalid --style "${raw}". Expected one of: nova, vega, maia.`
      })
  })

const parseModeFlag = (raw: string): Effect.Effect<RenderMode, CliUsageError> =>
  Effect.try({
    try: () => decodeRenderMode(raw),
    catch: () =>
      new CliUsageError({
        message: `Invalid --mode "${raw}". Expected one of: t3, standalone.`
      })
  })

const nextArg = (
  args: ReadonlyArray<string>,
  index: number,
  flag: string,
  isOption: (value: string) => boolean = (value) => value.startsWith("-")
): Effect.Effect<string, CliUsageError> => {
  const val = args[index + 1]
  if (val === undefined || isOption(val)) {
    return Effect.fail(
      new CliUsageError({ message: `Missing value for ${flag}.` })
    )
  }
  return Effect.succeed(val)
}

const runCompileCmd = (
  args: ReadonlyArray<string>
): Effect.Effect<number, VisualError> =>
  Effect.gen(function* () {
    let inputPath: string | undefined
    let outputPath: string | undefined
    let style: ThemeStyle | undefined
    let mode: RenderMode | undefined
    let title: string | undefined
    let runCheck = false

    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i] ?? ""
      if (arg === "--input" || arg === "-i") {
        inputPath = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--output" || arg === "-o") {
        outputPath = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--style") {
        style = yield* parseStyleFlag(yield* nextArg(args, i, arg))
        i += 1
      } else if (arg === "--mode") {
        mode = yield* parseModeFlag(yield* nextArg(args, i, arg))
        i += 1
      } else if (arg === "--title") {
        // A title such as "-40 °C: does it start?" is fine.
        title = yield* nextArg(args, i, arg, (value) =>
          /^(?:--|-[io]$)/u.test(value)
        )
        i += 1
      } else if (arg === "--check") {
        runCheck = true
      } else {
        return yield* new CliUsageError({
          message: `Unknown compile option: ${arg}`
        })
      }
    }

    if (inputPath === undefined || outputPath === undefined) {
      return yield* new CliUsageError({
        message:
          "compile requires both --input <spec.json> and --output <out.html>."
      })
    }

    const options: CompileOptions = {
      ...(style !== undefined ? { style } : {}),
      ...(mode !== undefined ? { mode } : {}),
      ...(title !== undefined ? { title } : {})
    }

    const result = yield* compileVisualFile(inputPath, outputPath, options)
    for (const warning of result.warnings) {
      yield* Console.error(`Warning: ${warning}`)
    }

    if (runCheck) {
      const issues = checkStaticHtml(result.html)
      if (issues.length > 0) {
        return yield* new CheckFailureError({ issues })
      }
    }

    yield* Console.log(
      result.length === undefined
        ? `Compiled ${outputPath} (${String(result.bytes)} bytes, bundle ${String(result.bundleBytes)} bytes)`
        : `Compiled ${outputPath} (${String(result.bytes)} bytes). It uses ${result.length}.`
    )
    return 0
  })

const makeFolder = (folder: string): Effect.Effect<void, CompileError> =>
  Effect.tryPromise({
    try: async () => {
      await mkdir(folder, { recursive: true })
    },
    catch: (error) =>
      new CompileError({
        message: `Failed to make ${folder}: ${error instanceof Error ? error.message : String(error)}`
      })
  }).pipe(Effect.uninterruptible)

/** An earlier check may have left pictures of a page with the same name. */
const hasPictures = (
  folder: string,
  page: string,
  since: number
): Effect.Effect<boolean> =>
  Effect.promise(() => readdir(folder)).pipe(
    Effect.map((files) =>
      files.some(
        (file) =>
          file.startsWith(`${path.parse(page).name}-`) &&
          Bun.file(path.join(folder, file)).lastModified >= since
      )
    )
  )

const writeSpec = (
  specPath: string,
  spec: unknown
): Effect.Effect<void, CompileError> =>
  Effect.tryPromise({
    try: async (signal) => {
      await mkdir(path.dirname(path.resolve(specPath)), { recursive: true })
      await writeFile(specPath, `${JSON.stringify(spec, null, 2)}\n`, {
        encoding: "utf8",
        signal
      })
    },
    catch: (error) =>
      new CompileError({
        message: `Failed to write ${specPath}: ${error instanceof Error ? error.message : String(error)}`
      })
  })

const runPrCmd = (
  args: ReadonlyArray<string>
): Effect.Effect<number, VisualError> =>
  Effect.gen(function* () {
    let prRef: string | undefined
    let repo: string | undefined
    let local = false
    let base: string | undefined
    let cwd: string | undefined
    let outSpec: string | undefined
    let compileOut: string | undefined
    let style: ThemeStyle | undefined
    let mode: RenderMode | undefined
    let workbench = false

    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i] ?? ""
      if (arg === "--pr") {
        prRef = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--repo") {
        repo = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--local") {
        local = true
      } else if (arg === "--workbench") {
        workbench = true
      } else if (arg === "--base") {
        base = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--cwd") {
        cwd = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--out-spec") {
        outSpec = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--compile") {
        compileOut = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg === "--style") {
        style = yield* parseStyleFlag(yield* nextArg(args, i, arg))
        i += 1
      } else if (arg === "--mode") {
        mode = yield* parseModeFlag(yield* nextArg(args, i, arg))
        i += 1
      } else {
        return yield* new CliUsageError({
          message: `Unknown pr option: ${arg}`
        })
      }
    }

    if ((prRef === undefined && !local) || (prRef !== undefined && local)) {
      return yield* new CliUsageError({
        message: "pr requires exactly one of --pr <num|url> or --local."
      })
    }

    if (outSpec === undefined) {
      return yield* new CliUsageError({
        message: "pr requires --out-spec <spec.json>."
      })
    }

    const needsWorkbench = [
      ["--compile", compileOut],
      ["--style", style],
      ["--mode", mode]
    ].find(([, value]) => value !== undefined)?.[0]
    if (!workbench && needsWorkbench !== undefined) {
      return yield* new CliUsageError({
        message: `${needsWorkbench} needs --workbench. Without it, pr writes a starter that you complete first and then pass to compile.`
      })
    }

    const facts = local
      ? yield* fetchLocalBranch(base, cwd)
      : yield* fetchGithubPr(prRef ?? "", { repo, cwd, comments: workbench })

    if (!workbench) {
      const starter = explanationStarter(facts)
      yield* writeSpec(outSpec, starter)
      yield* Console.log(
        `Wrote a starter explanation to ${outSpec}\n${describeAllowance(starter.explanation.source.changed.core)}.\nReplace its title, write its lead, sections and limits, then run compile.`
      )
      return 0
    }

    const enrichedDoc = {
      ...workbenchDocument(facts),
      ...(style !== undefined ? { style } : {}),
      ...(mode !== undefined ? { mode } : {})
    }

    yield* writeSpec(outSpec, enrichedDoc)
    yield* Console.log(`Wrote PR spec to ${outSpec}`)

    if (compileOut !== undefined) {
      const options: CompileOptions = {
        ...(style !== undefined ? { style } : {}),
        ...(mode !== undefined ? { mode } : {})
      }
      const compiled = yield* compileVisualDocument(enrichedDoc, options)
      const htmlPath = compileOut
      yield* Effect.tryPromise({
        try: async (signal) => {
          await mkdir(path.dirname(path.resolve(htmlPath)), { recursive: true })
          await writeFile(htmlPath, compiled.html, {
            encoding: "utf8",
            signal
          })
        },
        catch: (error) =>
          new CompileError({
            message: `Failed to write ${htmlPath}: ${error instanceof Error ? error.message : String(error)}`
          })
      })
      for (const warning of compiled.warnings) {
        yield* Console.error(`Warning: ${warning}`)
      }
      yield* Console.log(
        `Compiled ${htmlPath} (${String(compiled.bytes)} bytes)`
      )
    }

    return 0
  })

const runCheckCmd = (
  args: ReadonlyArray<string>
): Effect.Effect<number, VisualError> =>
  Effect.gen(function* () {
    let browser = false
    let shots: string | undefined
    const files: Array<string> = []

    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i] ?? ""
      if (arg === "--browser") {
        browser = true
      } else if (arg === "--shots") {
        shots = yield* nextArg(args, i, arg)
        i += 1
      } else if (arg.startsWith("-")) {
        return yield* new CliUsageError({
          message: `Unknown check option: ${arg}`
        })
      } else {
        files.push(arg)
      }
    }

    if (files.length === 0) {
      return yield* new CliUsageError({
        message: "check requires at least one HTML file path."
      })
    }
    if (shots !== undefined && files.length > 1) {
      return yield* new CliUsageError({
        message: "--shots takes one HTML file at a time."
      })
    }
    if (shots !== undefined) yield* makeFolder(shots)

    const allIssues: Array<string> = []
    for (const file of files) {
      const started = yield* Clock.currentTimeMillis
      const issues = yield* checkHtmlFile(file, {
        browser,
        ...(shots !== undefined ? { shots } : {})
      })
      if (shots !== undefined && (yield* hasPictures(shots, file, started))) {
        yield* Console.log(`Pictures: ${path.resolve(shots)}`)
      }
      if (issues.length === 0) {
        yield* Console.log(`PASS: ${file}`)
      } else {
        for (const issue of issues) {
          allIssues.push(`${file}: ${issue}`)
        }
      }
    }

    if (allIssues.length > 0) {
      return yield* new CheckFailureError({ issues: allIssues })
    }

    return 0
  })

const runSchemaCmd = ([part, ...rest]: ReadonlyArray<string>): Effect.Effect<
  number,
  CliUsageError
> => {
  const shown =
    part === undefined
      ? SCHEMA_OVERVIEW
      : Object.entries(SCHEMA_OVERVIEW).find(([name]) => name === part)?.[1]
  return shown === undefined || rest.length > 0
    ? Effect.fail(
        new CliUsageError({
          message: `schema takes one of: ${Object.keys(SCHEMA_OVERVIEW).join(", ")}, or nothing for all of them.`
        })
      )
    : Console.log(JSON.stringify(shown, null, 2)).pipe(Effect.as(0))
}

export const runCli = (
  argv: ReadonlyArray<string>
): Effect.Effect<number, VisualError> => {
  const [command, ...rest] = argv
  if (
    command === undefined ||
    command === "--help" ||
    command === "-h" ||
    command === "help"
  ) {
    return Console.log(HELP_TEXT).pipe(Effect.as(0))
  }

  switch (command) {
    case "compile":
      return runCompileCmd(rest)
    case "pr":
      return runPrCmd(rest)
    case "check":
      return runCheckCmd(rest)
    case "schema":
      return runSchemaCmd(rest)
    default:
      return Effect.fail(
        new CliUsageError({
          message: `Unknown command "${command}". Run "effect-visual --help" for usage.`
        })
      )
  }
}

if (import.meta.main) {
  const exitCode = await Effect.runPromise(
    runCli(process.argv.slice(2)).pipe(
      Effect.catch((error) => {
        const detail =
          error._tag === "CheckFailureError"
            ? error.issues.join("\n")
            : error.message
        return Console.error(`[${error._tag}] ${detail}`).pipe(Effect.as(1))
      })
    )
  )
  process.exitCode = exitCode
}
