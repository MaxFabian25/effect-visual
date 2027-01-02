import { readFile } from "node:fs/promises"
import * as path from "node:path"
import { Cause, Effect, Predicate, Schema } from "effect"
import { HtmlServer } from "effect/ui/html"
import {
  countFreeWords,
  countWords,
  describeLength,
  overAllowance,
  plainText
} from "../core/explanation.js"
import { calculate, chartSeries, startValues } from "../core/decision.js"
import { withoutRoom } from "../core/explanationFigures.js"
import { balance } from "../core/waterfall.js"
import { CompileError, SpecDecodeError } from "../errors.js"
import { illustrate, ModelInputSchema } from "../models/index.js"
import type { RenderMode, ThemeStyle } from "../schema/common.js"
import type { VisualBlock } from "../schema/blocks.js"
import { decodeExplanation } from "../schema/explanation.js"
import { decodeVisualDocument } from "../schema/index.js"
import type { VisualDocument } from "../schema/index.js"
import { explanationStyles } from "../theme/explanation.js"
import { generateVisualStylesheet } from "../theme/styles.js"
import { ExplanationPage } from "../ui/ExplanationView.js"
import { embedFont, embedImages } from "./embed.js"
import { writeText } from "./shared.js"

const T3_BYTE_WARN_THRESHOLD = 512_000

export interface CompileOptions {
  readonly style?: ThemeStyle
  readonly mode?: RenderMode
  readonly title?: string
  /** The folder that the image paths of an explanation start from. A file's own folder is the default. */
  readonly baseDir?: string
}

export interface CompileResult {
  readonly html: string
  readonly bytes: number
  readonly bundleBytes: number
  readonly warnings: ReadonlyArray<string>
  /** The document with its defaults filled in. An explanation has none. */
  readonly doc?: VisualDocument
  /** How much of its allowance an explanation uses. */
  readonly length?: string
}

export const safeJsonForScript = (obj: unknown): string =>
  JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")

export const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

/** Bun says only "Bundle failed" and lists what went wrong, such as a missing file, in `errors`. */
const bundleFailure = (error: unknown): string =>
  error instanceof AggregateError
    ? [error.message, ...error.errors.map(String)].join("\n")
    : error instanceof Error
      ? error.message
      : String(error)

const bundles = new Map<string, string>()

const bundleClientEntry = (
  doc: VisualDocument
): Effect.Effect<string, CompileError> => {
  const tags = new Set(doc.blocks.map((block) => block._tag))
  const scenes =
    tags.has("Illustration") ||
    tags.has("Flow") ||
    tags.has("Map") ||
    tags.has("Simulation")
  const define = {
    "import.meta.env.EV_OMIT_FIGURE": String(!tags.has("Figure")),
    "import.meta.env.EV_OMIT_WORKBENCH": String(!tags.has("PrWorkbench")),
    "import.meta.env.EV_OMIT_SCENES": String(!scenes)
  }
  const key = JSON.stringify(define)
  const cached = bundles.get(key)
  if (cached !== undefined) return Effect.succeed(cached)

  return Effect.uninterruptible(
    Effect.tryPromise({
      try: async () => {
        const entryPath = path.resolve(
          import.meta.dirname,
          "../client/entry.ts"
        )
        // The whole widget index would add 86 KB to a pull request page. The
        // package sits beside this one when another project installs both.
        const directFuzzyPath = path.join(
          path.dirname(
            Bun.resolveSync("effect-ui-extra/widgets", import.meta.dirname)
          ),
          "fuzzy.ts"
        )
        const built = await Bun.build({
          entrypoints: [entryPath],
          target: "browser",
          format: "iife",
          minify: true,
          conditions: ["production"],
          plugins: [
            {
              name: "document-views",
              setup(build) {
                const app = new Bun.Transpiler({ loader: "ts", define })
                build.onLoad(
                  { filter: /[/\\]ui[/\\]App\.ts$/ },
                  async ({ path }) => ({
                    contents: app.transformSync(await Bun.file(path).text()),
                    loader: "ts"
                  })
                )
                build.onResolve(
                  { filter: /^effect-ui-extra\/widgets$/ },
                  () => ({ path: directFuzzyPath })
                )
              }
            }
          ]
        })
        if (!built.success) {
          const logLines = built.logs.map((entry) => entry.message).join("\n")
          throw new Error(
            logLines.length > 0
              ? `Client bundle failed:\n${logLines}`
              : "Client bundle failed with no build logs."
          )
        }
        const artifact = built.outputs[0]
        if (artifact === undefined) {
          throw new Error("Client bundle produced no output artifact.")
        }
        const js = await artifact.text()
        const safeJs = js.replace(/<\/script/gi, "<\\/script")
        bundles.set(key, safeJs)
        return safeJs
      },
      catch: (error) => new CompileError({ message: bundleFailure(error) })
    })
  )
}

const t3SizeWarnings = (
  mode: RenderMode,
  bytes: number,
  advice: string
): ReadonlyArray<string> =>
  mode === "t3" && bytes > T3_BYTE_WARN_THRESHOLD
    ? [
        `Compiled HTML is ${String(bytes)} bytes in t3 mode (> ${String(T3_BYTE_WARN_THRESHOLD)} bytes). ${advice}`
      ]
    : []

/** Without a stated ending there is nothing to check the values against, so the author reads what they add up to. */
const uncheckedEndings = (
  blocks: ReadonlyArray<VisualBlock>
): ReadonlyArray<string> =>
  blocks.flatMap((block) => {
    const chart = Predicate.isTagged(block, "Playground")
      ? block.chart && {
          ...block.chart,
          series: chartSeries(
            block.chart,
            calculate(block, startValues(block)).scope
          )
        }
      : Predicate.isTagged(block, "Chart")
        ? block
        : undefined
    if (chart?.chartType !== "waterfall" || chart.ending) return []
    const total = balance(chart.series[0]?.values ?? [])
    return chart.categories.length > 0 && Number.isFinite(total)
      ? [
          `The waterfall "${chart.ariaLabel}" ends at ${String(total)}, the sum of its values. Compare that with your source, and state the balance there as "ending": { "value": ... } to have it checked.`
        ]
      : []
  })

const compileExplanation = Effect.fnUntraced(function* (
  input: unknown,
  options: CompileOptions = {}
): Effect.fn.Return<CompileResult, SpecDecodeError | CompileError> {
  if (options.style !== undefined)
    return yield* new CompileError({
      message:
        "An explanation has one look of its own, so it takes no style. Omit --style."
    })
  if (options.title !== undefined)
    return yield* new CompileError({
      message:
        "An explanation carries its own title. Change it in the input and omit --title."
    })
  const explanation = yield* decodeExplanation(input)
  for (const { heading, figure } of explanation.sections) {
    const problem = figure && withoutRoom(figure)
    if (problem !== undefined)
      return yield* new CompileError({
        message: `The figure under "${heading}": ${problem}`
      })
  }
  const page = yield* HtmlServer.renderToHtml(ExplanationPage, {
    explanation: yield* embedImages(explanation, options.baseDir)
  })
  if (page.failures.length > 0)
    return yield* new CompileError({
      message: `The explanation could not be drawn: ${page.failures.map(({ cause }) => Cause.pretty(cause)).join("; ")}`
    })

  const linesOfCode = explanation.source.changed.core
  const used = {
    sections: explanation.sections.length,
    words: countWords(page.html) - countFreeWords(explanation)
  }
  const tooLong = overAllowance(linesOfCode, used)
  if (tooLong !== undefined)
    return yield* new CompileError({ message: tooLong })

  const mode = options.mode ?? "standalone"
  const html = [
    '<!doctype html><html lang="en"><head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(plainText(explanation.title))}</title>`,
    "<style>",
    yield* embedFont("geist", "Geist"),
    yield* embedFont("geist-mono", "Geist Mono"),
    explanationStyles,
    `</style></head><body data-mode="${mode}">`,
    page.html,
    "</body></html>"
  ].join("\n")
  const bytes = Buffer.byteLength(html, "utf8")
  return {
    html,
    bytes,
    bundleBytes: 0,
    length: describeLength(linesOfCode, used),
    warnings: t3SizeWarnings(
      mode,
      bytes,
      "Consider --mode standalone or smaller images. Never leave out evidence to get below this size."
    )
  }
})

const decodeModel = Schema.decodeUnknownEffect(ModelInputSchema, {
  onExcessProperty: "error"
})

export const compileVisualDocument = (
  input: unknown,
  options?: CompileOptions
): Effect.Effect<CompileResult, SpecDecodeError | CompileError> =>
  Effect.gen(function* () {
    if (Predicate.hasProperty(input, "explanation"))
      return yield* compileExplanation(input, options)

    const source = Predicate.hasProperty(input, "model")
      ? yield* decodeModel(input).pipe(
          Effect.mapError(
            (error) => new SpecDecodeError({ message: error.message })
          )
        )
      : undefined
    const decoded = yield* decodeVisualDocument(
      source ? illustrate(source) : input
    )
    if (
      source &&
      options?.title !== undefined &&
      options.title !== decoded.title
    )
      return yield* new CompileError({
        message: "The model supplies the title. Omit --title."
      })

    const style: ThemeStyle = options?.style ?? decoded.style ?? "nova"
    const mode: RenderMode = options?.mode ?? decoded.mode ?? "t3"
    const title: string = options?.title ?? decoded.title
    if (decoded.context && title.trim().length === 0) {
      return yield* new CompileError({
        message: "Give the report a title that names its subject."
      })
    }

    const doc: VisualDocument = {
      ...decoded,
      title,
      style,
      mode
    }

    const css = [
      yield* embedFont("geist", "Geist"),
      yield* embedFont("geist-mono", "Geist Mono"),
      generateVisualStylesheet(doc.blocks)
    ].join("\n")
    const safeBundle = yield* bundleClientEntry(doc)
    const safeJson = safeJsonForScript(doc)

    const html = [
      "<!doctype html>",
      `<html lang="en" data-style="${style}">`,
      "<head>",
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width,initial-scale=1">',
      `<title>${escapeHtml(title)}</title>`,
      `<style>${css}</style>`,
      "</head>",
      `<body data-mode="${mode}"${source ? " data-model" : ""}>`,
      '<div id="ev-app"></div>',
      source
        ? `<script id="ev-model-json" type="application/json">${safeJsonForScript(source)}</script>`
        : "",
      `<script id="ev-spec-json" type="application/json">${safeJson}</script>`,
      `<script>${safeBundle}</script>`,
      "</body>",
      "</html>"
    ].join("")

    const bytes = Buffer.byteLength(html, "utf8")
    const bundleBytes = Buffer.byteLength(safeBundle, "utf8")
    const warnings = [
      ...uncheckedEndings(doc.blocks),
      ...t3SizeWarnings(
        mode,
        bytes,
        "Consider --mode standalone or collapsing mechanical diffs. Never leave out evidence to get below this size."
      )
    ]

    return {
      html,
      bytes,
      bundleBytes,
      warnings,
      doc
    }
  })

const decodeJsonUnknown = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Unknown),
  { onExcessProperty: "error" }
)

export const compileVisualFile = (
  inputPath: string,
  outputPath: string,
  options?: CompileOptions
): Effect.Effect<CompileResult, SpecDecodeError | CompileError> =>
  Effect.gen(function* () {
    const raw = yield* Effect.tryPromise({
      try: (signal) => readFile(inputPath, { encoding: "utf8", signal }),
      catch: (error) =>
        new CompileError({
          message: `Failed to read ${inputPath}: ${error instanceof Error ? error.message : String(error)}`
        })
    })

    const parsed = yield* decodeJsonUnknown(raw).pipe(
      Effect.mapError(
        (error) =>
          new CompileError({
            message: `Invalid JSON in ${inputPath}: ${error.message}`
          })
      )
    )

    const result = yield* compileVisualDocument(parsed, {
      baseDir: path.dirname(path.resolve(inputPath)),
      ...options
    })

    yield* writeText(outputPath, result.html)

    return result
  })
