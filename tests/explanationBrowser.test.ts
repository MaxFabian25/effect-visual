import { describe, expect, test } from "bun:test"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { compileVisualFile } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"

/** Compiles an example, plants a fault in it and gives what the browser check says. */
const audit = async (
  name: "small" | "large",
  plant: (html: string) => string = (html) => html
) => {
  const dir = await mkdtemp(join(tmpdir(), "ev-explanation-"))
  try {
    const file = join(dir, "page.html")
    const input = join(import.meta.dir, `../examples/explanation-${name}.json`)
    const { html } = await Effect.runPromise(compileVisualFile(input, file))
    await writeFile(file, plant(html))
    return await Effect.runPromise(checkHtmlFile(file, { browser: true }))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe.skipIf(Bun.which("agent-browser") === null)(
  "explanation pages in a browser",
  () => {
    test.each(["small", "large"] as const)(
      "the %s example passes",
      async (name) => {
        expect(await audit(name)).toEqual([])
      },
      60_000
    )

    test.each([
      [
        "two labels that overlap",
        "<style>.step.first > span { position: relative; left: 60% }</style>",
        'Figure 2 (Steps): overlapping labels "Look in its own folder" and "Find nothing"'
      ],
      [
        "a label that a line crosses",
        "<style>.row:first-child .bar code { position: relative; left: 60px }</style>",
        'Figure 1 (Amounts): a line crosses the label "500,710 bytes"'
      ],
      [
        "text that is cut off",
        "<style>h1 { height: 12px; overflow: hidden }</style>",
        'clipped or hidden h1 "The size of a pull request page"'
      ],
      [
        "text that is hidden",
        "<style>figcaption { visibility: hidden }</style>",
        'clipped or hidden figcaption "Blue is the page that grew.'
      ],
      [
        "a word that doesn't fit in its step",
        "<style>.step { max-width: 40px }</style>",
        'clipped or hidden span "Pack the whole library"'
      ],
      [
        "an image that shows nothing",
        '<img alt="Order form" src="data:image/png;base64,iVBORw0KGgo=">',
        'the image "Order form" shows nothing'
      ],
      [
        "an image that is hidden",
        `<img alt="Order form" style="opacity: 0" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=">`,
        'clipped or hidden img "Order form"'
      ],
      ["a script", "<script>1</script>", "Explanation: the page has a script"]
    ])(
      "reports %s at every width and in both colour schemes",
      async (_, added, message) => {
        const issues = await audit("small", (html) =>
          html.replace("</main>", `${added}</main>`)
        )
        expect(
          issues.filter((issue) => issue.includes(message)),
          issues.join("\n")
        ).toHaveLength(4)
      },
      60_000
    )

    test("--shots saves the whole page in every view, and a PDF", async () => {
      const dir = await mkdtemp(join(tmpdir(), "ev-shots-"))
      const run = (...args: ReadonlyArray<string>) =>
        Bun.spawnSync(
          [
            process.execPath,
            join(import.meta.dir, "../src/cli/index.ts"),
            ...args
          ],
          { cwd: dir }
        )
      try {
        const input = join(
          import.meta.dir,
          "../examples/explanation-small.json"
        )
        const compiled = run("compile", "-i", input, "-o", "page.html")
        expect(compiled.stdout.toString()).toMatch(
          /It uses 2 of 2 sections and \d+ of 320 words\./u
        )
        const { exitCode, stdout } = run(
          "check",
          "page.html",
          "--shots",
          "new/pictures"
        )
        expect(exitCode, stdout.toString()).toBe(0)
        const folder = join(dir, "new/pictures")
        const files = [...(await readdir(folder))].sort()
        expect(files).toEqual([
          "page-390-dark.png",
          "page-390-light.png",
          "page-728-dark.png",
          "page-728-light.png",
          "page-print.pdf"
        ])
        const contents = await Promise.all(
          files.map((file) => readFile(join(folder, file)))
        )
        const [narrowDark, narrow, wideDark, wide, pdf] = contents
        // A PNG keeps its width and height as two numbers from byte 16.
        for (const [picture, width] of [
          [narrowDark, 390],
          [narrow, 390],
          [wideDark, 728],
          [wide, 728]
        ] as const) {
          expect(picture?.readUInt32BE(16)).toBe(width)
          expect(picture?.readUInt32BE(20)).toBeGreaterThan(1200)
        }
        expect(narrowDark?.equals(narrow ?? Buffer.alloc(0))).toBe(false)
        expect(pdf?.subarray(0, 5).toString()).toBe("%PDF-")

        const two = run("check", "a.html", "b.html", "--shots", "new")
        expect(two.exitCode).toBe(1)
        expect(two.stderr.toString()).toContain("one HTML file at a time")
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    }, 60_000)

    test("reports a page whose figures are gone", async () => {
      const issues = await audit("small", (html) =>
        html.replaceAll(/<figure[\s\S]*?<\/figure>/gu, "")
      )
      expect(
        issues.filter((issue) => issue.includes("the page has no figure"))
      ).toHaveLength(4)
    }, 60_000)
  }
)
