import { describe, expect, test } from "vite-plus/test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { checkHtmlFile } from "../src/compiler/check.js"
import { FigureBlockSchema } from "../src/schema/index.js"

const road = {
  title: "Where does the car stop?",
  context: {
    conclusion: "The front bumper reaches 40 m.",
    source: "Worked example",
    date: "18 December 2026",
    limits: "Flat road."
  },
  blocks: [
    FigureBlockSchema.make({
      title: "Reaction and braking",
      layout: "sequence",
      height: 100,
      frames: [
        {
          label: "Stopping distance",
          equation: "20 m + 20 m = 40 m",
          caption: "The driver brakes at 20 m and stops at 40 m.",
          drawing: {
            alt: "The car stops at 40 m.",
            scale: { left: 10, right: 310, min: -10, max: 50, unit: "m" },
            paths: [
              {
                d: "M60 64H160",
                width: 6,
                measure: { name: "Reaction", unit: "m", left: 0 }
              },
              {
                d: "M160 64H260",
                measure: { name: "Braking", unit: "m", left: 20, right: 40 }
              },
              {
                d: "M230 58V44H250L260 50V58Z",
                measure: { name: "Bumper", unit: "m", right: 40 }
              },
              { d: "M260 28V73", dash: true }
            ],
            labels: [
              { x: 160, y: 22, text: "20 m", anchor: "middle" },
              { x: 260, y: 22, text: "40 m", anchor: "middle" }
            ],
            notes: [
              {
                x: 60,
                y: 40,
                label: "Start",
                text: "The driver sees a hazard."
              }
            ]
          }
        }
      ]
    })
  ]
} as const

const withPage = async (
  check: (file: string, html: string) => Promise<void>,
  copies = 1
) => {
  const [figure] = road.blocks
  const frames = Array.from({ length: copies }, (_, i) => ({
    ...figure.frames[0],
    label: `Case ${String(i + 1)}`
  }))
  const { html } = await Effect.runPromise(
    compileVisualDocument({
      ...road,
      blocks: [{ ...figure, frames }]
    })
  )
  const dir = await mkdtemp(join(tmpdir(), "ev-measured-"))
  try {
    const file = join(dir, "road.html")
    await writeFile(file, html)
    await check(file, html)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test("the CLI does not claim a browser check passed without agent-browser", () =>
  withPage(async (file) => {
    expect(await Effect.runPromise(checkHtmlFile(file))).toEqual([])
    const result = Bun.spawnSync(
      [
        process.execPath,
        join(import.meta.dirname, "../src/cli/index.ts"),
        "check",
        file,
        "--browser"
      ],
      { env: { PATH: join(file, "no-browser") } }
    )
    expect(result.exitCode).toBe(1)
    expect(result.stderr.toString()).toContain("Browser check: failed to open")
    expect(result.stdout.toString()).not.toContain("PASS")
  }))

describe.skipIf(Bun.which("agent-browser") === null)(
  "rendered distances",
  () => {
    const audit = (file: string) =>
      Effect.runPromise(checkHtmlFile(file, { browser: true }))

    test(
      "stroke width and the nonzero origin do not move the measured edges",
      () =>
        withPage(async (file) => {
          expect(await audit(file)).toEqual([])
        }),
      30_000
    )

    test(
      "measures each edge independently even when the SVG agrees with the wrong path in the spec",
      () =>
        withPage(async (file, html) => {
          const changed = html
            .replace("M230 58V44H250L260 50V58Z", "M180 58V44H200L210 50V58Z")
            .replace("M160 64H260", "M110 64H210")
          expect(changed).not.toBe(html)
          await writeFile(file, changed)
          const issues = await audit(file)
          for (const reason of [
            "Bumper right edge",
            "Braking left edge",
            "Braking right edge"
          ]) {
            expect(
              issues.filter((issue) => issue.includes(reason)),
              issues.join("\n")
            ).toHaveLength(4)
          }
        }),
      30_000
    )

    const changes = [
      [
        "Bumper right edge",
        "find('path:nth-of-type(3)').style.transform = 'translateX(-50px)'"
      ],
      ["path 4", "find('path:nth-of-type(4)').setAttribute('d', 'M210 28V73')"],
      ["path 1", "find('path').style.translate = '0 12px'"],
      ["path 1", "find('path').style.stroke = 'transparent'"],
      [
        "path 4",
        "find('path:nth-of-type(4)').style.d = 'path(\"M210 28V73\")'"
      ],
      ["label 1", "find('text').style.translate = '40px'"],
      ["label 2", "find('text:nth-of-type(2)').setAttribute('x', '210')"],
      [
        "label 1",
        "find('text').textContent = '40 m'; find('text:nth-of-type(2)').textContent = '20 m'"
      ],
      ["equation", "find('.ev-equation').textContent = '120 m + 20 m = 40 m'"],
      [
        "caption",
        "find('figcaption > p:last-of-type').textContent = 'False: The driver brakes at 20 m and stops at 40 m.'"
      ],
      [
        "description",
        "find('svg').setAttribute('aria-label', 'The car stops at 30 m.')"
      ],
      ["note 1", "find('li strong').textContent = 'Start braking'"]
    ] as const

    test(
      "checks each mark, label and explanation in its own frame",
      () =>
        withPage(async (file, html) => {
          const edits = changes.map(
            ([, change], i) => `{
        const find = selector => frames[${String(i)}].querySelector(selector);
        ${change}
      }`
          )
          const changed = html.replace(
            "</body>",
            `<script>
        const mounted = new MutationObserver(() => {
          const frames = document.querySelectorAll('[data-ev-frame]');
          if (frames.length !== ${String(changes.length)}) return;
          mounted.disconnect();
          ${edits.join("\n")}
          document.querySelector('.ev-context p:last-child').textContent = 'Limits: Downhill.';
        });
        mounted.observe(document.body, { childList: true, subtree: true });
      </script></body>`
          )
          expect(changed).not.toBe(html)
          await writeFile(file, changed)
          const issues = await audit(file)
          for (const [i, [reason]] of changes.entries()) {
            const target = `Figure "Case ${String(i + 1)}":`
            expect(
              issues.filter(
                (issue) => issue.includes(target) && issue.includes(reason)
              ),
              issues.join("\n")
            ).toHaveLength(4)
          }
          expect(
            issues.filter((issue) => issue.includes("limits")),
            issues.join("\n")
          ).toHaveLength(4)
        }, changes.length),
      30_000
    )
  }
)
