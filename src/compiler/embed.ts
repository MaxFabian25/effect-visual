import { readFile, stat } from "node:fs/promises"
import * as path from "node:path"
import { Effect } from "effect"
import { CompileError } from "../errors.js"
import type { Explanation, ExplanationFigure } from "../schema/explanation.js"

export const embedFont = (name: "geist" | "geist-mono", family: string) =>
  Effect.tryPromise({
    try: async (signal) => {
      const pkg = `@fontsource-variable/${name}`
      const [font, license] = await Promise.all([
        readFile(
          new URL(
            import.meta.resolve(`${pkg}/files/${name}-latin-wght-normal.woff2`)
          ),
          { signal }
        ),
        readFile(new URL(import.meta.resolve(`${pkg}/LICENSE`)), {
          encoding: "utf8",
          signal
        })
      ])
      return `/* ${license} */
@font-face {
  font-family: '${family}';
  font-weight: 100 900;
  src: url(data:font/woff2;base64,${font.toString("base64")}) format('woff2');
}`
    },
    catch: (error) =>
      new CompileError({
        message: `Failed to embed ${family}: ${error instanceof Error ? error.message : String(error)}`
      })
  })

const MAX_IMAGE_BYTES = 2_000_000

/** The type comes from the first bytes, because a file's name can be wrong. */
const imageType = (bytes: Buffer): string | undefined => {
  const starts = (hex: string) =>
    bytes.subarray(0, hex.length / 2).toString("hex") === hex
  if (starts("89504e470d0a1a0a")) return "image/png"
  if (starts("ffd8ff")) return "image/jpeg"
  if (starts("52494646") && bytes.toString("latin1", 8, 12) === "WEBP")
    return "image/webp"
  return undefined
}

const embedImage = Effect.fnUntraced(function* (
  image: string,
  baseDir: string | undefined
): Effect.fn.Return<string, CompileError> {
  if (/^(?:[a-z][a-z\d+.-]+:|\/\/)/iu.test(image))
    return yield* new CompileError({
      message: `The image "${image.slice(0, 120)}" is an address. A page loads nothing from outside, so save the image as a file beside the input and give its path.`
    })
  if (baseDir === undefined)
    return yield* new CompileError({
      message: `The image "${image}" needs a folder. Pass baseDir, the folder that image paths start from.`
    })
  const file = path.resolve(baseDir, image)
  const unreadable = () =>
    new CompileError({
      message: `The image "${image}" isn't a file at ${file}.`
    })
  const info = yield* Effect.uninterruptible(
    Effect.tryPromise({ try: () => stat(file), catch: unreadable })
  )
  if (!info.isFile()) return yield* unreadable()
  if (info.size > MAX_IMAGE_BYTES)
    return yield* new CompileError({
      message: `The image "${image}" has ${String(info.size)} bytes, and a page takes up to ${String(MAX_IMAGE_BYTES)} for each image. Crop it or save it smaller.`
    })
  const bytes = yield* Effect.tryPromise({
    try: (signal) => readFile(file, { signal }),
    catch: unreadable
  })
  const type = imageType(bytes)
  if (type === undefined)
    return yield* new CompileError({
      message: `The image "${image}" isn't a PNG, JPEG or WebP file.`
    })
  return `data:${type};base64,${bytes.toString("base64")}`
})

const embedFigure = Effect.fnUntraced(function* (
  figure: ExplanationFigure,
  baseDir: string | undefined
): Effect.fn.Return<ExplanationFigure, CompileError> {
  if (!("views" in figure)) return figure
  const views = []
  for (const view of figure.views)
    views.push(
      "image" in view
        ? { ...view, image: yield* embedImage(view.image, baseDir) }
        : view
    )
  return { ...figure, views }
})

/** Replaces the path of each image with the image itself. */
export const embedImages = Effect.fnUntraced(function* (
  explanation: Explanation,
  baseDir: string | undefined
): Effect.fn.Return<Explanation, CompileError> {
  const embed = Effect.fnUntraced(function* (
    section: Explanation["sections"][number]
  ): Effect.fn.Return<typeof section, CompileError> {
    return section.figure === undefined
      ? section
      : { ...section, figure: yield* embedFigure(section.figure, baseDir) }
  })
  const [first, ...rest] = explanation.sections
  return {
    ...explanation,
    sections: [
      yield* embed(first),
      ...(yield* Effect.forEach(rest, embed, { concurrency: 1 }))
    ]
  }
})
