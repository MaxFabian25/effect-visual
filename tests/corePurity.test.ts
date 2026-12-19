import { expect, test } from "vite-plus/test"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"

const ROOT = path.resolve(import.meta.dirname, "..")
const CORE = path.join(ROOT, "src", "core")
const PURE_DIRS = [CORE, path.join(ROOT, "src", "schema")]
const FIX =
  "src/core holds pure engines that run in the browser bundle and in tests. Move file, process, network, DOM or rendering work to src/compiler or src/ui and pass the data in."
const ALLOWED_GLOBALS = /Cannot find name '(?:TextEncoder|TextDecoder)'/

const isAllowedImport = (file: string, specifier: string): boolean => {
  if (specifier === "effect") return true
  if (specifier.startsWith("effect/"))
    return !/^effect\/ui(?:\/|$)/.test(specifier)
  if (!specifier.startsWith(".")) return false
  const target = path.resolve(path.dirname(file), specifier)
  return PURE_DIRS.some((dir) => target.startsWith(`${dir}${path.sep}`))
}

test("src/core imports only effect, src/core and src/schema", () => {
  const sources = new Bun.Glob("**/*.{ts,tsx,mts,cts}")
  const violations: Array<string> = []
  for (const name of sources.scanSync({ cwd: CORE, dot: true })) {
    const file = path.join(CORE, name)
    const transpiler = new Bun.Transpiler({
      loader: name.endsWith(".tsx") ? "tsx" : "ts"
    })
    for (const entry of transpiler.scanImports(fs.readFileSync(file, "utf8"))) {
      if (!isAllowedImport(file, entry.path)) {
        violations.push(`src/core/${name} imports ${entry.path}`)
      }
    }
  }
  expect(violations, FIX).toEqual([])
})

const CONFIG = path.join(ROOT, "tests", "core-purity.tsconfig.json")

const checkPlatform = (config: string) => {
  const proc = Bun.spawnSync(
    [
      path.join(ROOT, "node_modules", ".bin", "effect-tsgo"),
      "tsc",
      "--noEmit",
      "--pretty",
      "false",
      "--listFiles",
      "-p",
      config
    ],
    { cwd: ROOT }
  )
  const output = `${proc.stdout.toString()}${proc.stderr.toString()}`
  const lines = output.split(/\r?\n/)
  const tsErrors = lines.filter((line) => line.includes("error TS"))
  if (proc.exitCode !== 0 && tsErrors.length === 0) {
    throw new Error(`The src/core typecheck did not run:\n${output}`)
  }
  const platforms = new Set<string>()
  for (const line of lines) {
    const file = line.replaceAll("\\", "/")
    if (!file.endsWith(".d.ts")) continue
    const pkg = file.match(/\/node_modules\/(@types\/(?:bun|node)|bun-types)\//)
    if (pkg?.[1]) platforms.add(pkg[1])
    if (file.endsWith("/lib.dom.d.ts")) platforms.add("lib.dom.d.ts")
  }
  return {
    errors: tsErrors.filter((line) => !ALLOWED_GLOBALS.test(line)),
    platforms: [...platforms]
  }
}

test("src/core uses no Bun, Node or DOM API", () => {
  expect(checkPlatform(CONFIG), FIX).toEqual({ errors: [], platforms: [] })
})

test("a type import cannot silently enable platform APIs across files", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "core-purity-"))
  try {
    const config = path.join(root, "tsconfig.json")
    fs.writeFileSync(
      config,
      JSON.stringify({
        extends: CONFIG,
        compilerOptions: {
          typeRoots: [path.join(ROOT, "node_modules/@types")]
        },
        include: ["*.mts"]
      })
    )
    fs.writeFileSync(
      path.join(root, "typed.mts"),
      `import type { BunFile } from "bun"
export const openSpec = (path: string): BunFile => Bun.file(path)`
    )
    fs.writeFileSync(
      path.join(root, "other.mts"),
      `/// <reference lib="dom" />
export const title = () => Bun.file(document.title)`
    )
    const { errors, platforms } = checkPlatform(config)
    expect(errors).toEqual([])
    expect(platforms).toContain("@types/bun")
    expect(platforms).toContain("@types/node")
    expect(platforms).toContain("lib.dom.d.ts")
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
