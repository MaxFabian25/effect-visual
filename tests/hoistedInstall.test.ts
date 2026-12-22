import { expect, test } from "bun:test"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { Effect } from "effect"
import { compileVisualDocument } from "../src/compiler/build.js"
import { PrWorkbenchBlockSchema } from "../src/schema/blocks.js"

const ROOT = path.resolve(import.meta.dirname, "..")

const WORKBENCH = {
  title: "Hoisted install",
  blocks: [
    PrWorkbenchBlockSchema.make({
      title: "Example pull request",
      files: [
        {
          filename: "src/a.ts",
          status: "added",
          category: "core",
          additions: 1,
          deletions: 0,
          patch: "@@ -0,0 +1 @@\n+export const a = 1"
        }
      ]
    })
  ]
}

test("a pull request page is the same when another project installs effect-visual", async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "ev-hoisted-"))
  try {
    // A package manager puts effect-visual and its dependencies side by side.
    const modules = path.join(project, "node_modules")
    const installed = path.join(modules, "effect-visual")
    fs.mkdirSync(installed, { recursive: true })
    for (const name of ["src", "package.json"]) {
      fs.cpSync(path.join(ROOT, name), path.join(installed, name), {
        recursive: true
      })
    }
    for (const name of fs.readdirSync(path.join(ROOT, "node_modules"))) {
      fs.symlinkSync(
        path.join(ROOT, "node_modules", name),
        path.join(modules, name)
      )
    }
    const input = path.join(project, "spec.json")
    const output = path.join(project, "page.html")
    fs.writeFileSync(input, JSON.stringify(WORKBENCH))

    const child = Bun.spawnSync(
      [
        process.execPath,
        path.join(installed, "src/cli/index.ts"),
        "compile",
        "--input",
        input,
        "--output",
        output
      ],
      { cwd: project, stderr: "pipe" }
    )
    expect(child.stderr.toString()).toBe("")
    expect(child.exitCode).toBe(0)

    const { html } = await Effect.runPromise(compileVisualDocument(WORKBENCH))
    const page = fs.readFileSync(output, "utf8")
    expect(page.length).toBe(html.length)
    expect(page === html).toBe(true)
  } finally {
    fs.rmSync(project, { recursive: true, force: true })
  }
})
