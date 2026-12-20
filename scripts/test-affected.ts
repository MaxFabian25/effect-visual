import { execFileSync } from "node:child_process"
import { Config, Console, Effect, Option } from "effect"

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" })

function relatedFiles(base: string) {
  if (!/^[\da-f]{40}$/i.test(base)) return undefined
  if (git("ls-files", "--others", "--exclude-standard", "-z")) return undefined

  const diff = git(
    "diff",
    "--name-status",
    "--no-renames",
    "--no-ext-diff",
    "-z",
    base,
    "--"
  ).split("\0")

  const inputs = new Set<string>()
  for (let i = 0; i < diff.length - 1; i += 2) {
    const file = diff[i + 1]
    if (diff[i] !== "M" || !file) return undefined
    if (["README.md", "AGENTS.md", "PRODUCT.md"].includes(file)) continue
    if (/^examples\/[\w-]+\.json$/.test(file)) {
      inputs.add("tests/examples.test.ts")
      inputs.add("tests/decisions.test.ts")
    } else if (
      /^src\/(cli|client|compiler|core|models|schema|theme|ui)\/[\w-]+\.ts$/.test(
        file
      )
    ) {
      inputs.add("src/compiler/build.ts")
      inputs.add("tests/measuredBrowser.test.ts")
      if (/^src\/(core|schema)\//.test(file))
        inputs.add("tests/corePurity.test.ts")
    } else if (!/^tests\/[\w-]+\.test\.ts$/.test(file)) {
      return undefined
    }
    inputs.add(file)
  }
  return [...inputs]
}

const base = await Effect.runPromise(
  Config.String("BASE_SHA").pipe(Config.withDefault(""))
)
const files = Option.getOrUndefined(Option.liftThrowable(relatedFiles)(base))

if (files?.length === 0) {
  await Effect.runPromise(Console.log("No affected tests."))
} else {
  const command = files
    ? [
        "bun",
        "--no-env-file",
        "--bun",
        "vp",
        "test",
        "related",
        "--run",
        "--no-passWithNoTests",
        ...files
      ]
    : ["bun", "run", "test"]
  const result = Bun.spawnSync(command, {
    stdio: ["inherit", "inherit", "inherit"]
  })
  process.exitCode = result.success ? 0 : 1
}
