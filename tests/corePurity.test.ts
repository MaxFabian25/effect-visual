import { expect, test } from "bun:test"
import * as fs from "node:fs"
import * as path from "node:path"

const ROOT = path.resolve(import.meta.dir, "..")
const CORE = path.join(ROOT, "src", "core")
const PURE_DIRS = [CORE, path.join(ROOT, "src", "schema")]
const FIX =
  "src/core holds pure engines that run in the browser bundle and in tests. Move file, process, network, DOM or rendering work to src/compiler or src/ui and pass the data in."
// WHATWG encoding globals exist in every runtime and do no I/O.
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
  const transpiler = new Bun.Transpiler({ loader: "ts" })
  const violations = fs
    .readdirSync(CORE)
    .filter((name) => name.endsWith(".ts"))
    .flatMap((name) => {
      const file = path.join(CORE, name)
      return transpiler
        .scanImports(fs.readFileSync(file, "utf8"))
        .filter((entry) => !isAllowedImport(file, entry.path))
        .map((entry) => `src/core/${name} imports ${entry.path}`)
    })
  if (violations.length > 0) throw new Error(`${FIX}\n${violations.join("\n")}`)
  expect(violations).toEqual([])
})

test("src/core uses no Bun, Node or DOM API", () => {
  const proc = Bun.spawnSync(
    [
      path.join(ROOT, "node_modules", ".bin", "effect-tsgo"),
      "tsc",
      "--noEmit",
      "-p",
      "tests/core-purity.tsconfig.json"
    ],
    { cwd: ROOT }
  )
  const output = `${proc.stdout.toString()}${proc.stderr.toString()}`
  const tsErrors = output
    .split("\n")
    .filter((line) => line.includes("error TS"))
  if (proc.exitCode !== 0 && tsErrors.length === 0) {
    throw new Error(`The src/core typecheck did not run:\n${output}`)
  }
  const violations = tsErrors.filter((line) => !ALLOWED_GLOBALS.test(line))
  if (violations.length > 0) throw new Error(`${FIX}\n${violations.join("\n")}`)
  expect(violations).toEqual([])
})
