// Prints the names in `.effect-tests.json` that the changes since $BASE_SHA can
// affect. After a push to main, the planted faults wait for the daily run,
// unless everything has to run.
import { execFileSync } from "node:child_process"
import { Config, Console, Effect } from "effect"

const FAULTS = "verify:faults"
const ALL = [...new Bun.Glob("tests/**/*.test.ts").scanSync(".")].sort()

type Rows = ReadonlyArray<readonly [RegExp, ReadonlyArray<string>]>

/** The first row that fits a file names its tests. A file without a row runs everything. */
const DOCUMENTS: Rows = [
  // One test opens the README as a page. No test reads the others.
  [/^README\.md$/u, ["tests/runFolder.test.ts"]],
  [/^(?:AGENTS|PRODUCT)\.md$|^\.vscode\/|^\.github\/dependabot\.yml$/u, []]
]
const CODE: Rows = [
  [
    /^examples\/[\w-]+\.json$/u,
    [
      "tests/examples.test.ts",
      "tests/decisions.test.ts",
      "tests/explanation.test.ts",
      "tests/explanationBrowser.test.ts",
      "tests/scenesUi.test.ts"
    ]
  ],
  [/^src\//u, [...ALL, FAULTS]],
  [/^scripts\/verify-faults\.ts$/u, [FAULTS]],
  // Someone runs it by hand.
  [/^scripts\/random-figures\.ts$/u, []]
]
// The planted faults check only src/.
const ownTest = (file: string) => (ALL.includes(file) ? [file] : undefined)

const testsOf = (status: string, file: string) => {
  const documents = DOCUMENTS.find(([files]) => files.test(file))
  if (documents !== undefined) return documents[1]
  // Git still names a deleted file, and a new one can change what a test finds.
  if (status !== "M") return undefined
  return CODE.find(([files]) => files.test(file))?.[1] ?? ownTest(file)
}

const main = Effect.gen(function* () {
  const base = yield* Config.String("BASE_SHA")
  const event = yield* Config.String("GITHUB_EVENT_NAME").pipe(
    Config.withDefault("pull_request")
  )
  // `git diff` leaves out a file that Git doesn't track yet.
  const [untracked = ""] = execFileSync(
    "git",
    ["ls-files", "--others", "--exclude-standard", "-z"],
    { encoding: "utf8" }
  ).split("\0")
  if (untracked !== "") {
    return yield* Console.log(
      JSON.stringify({ everything: `${untracked} is new` })
    )
  }
  const names = new Set<string>([])
  const diff = execFileSync(
    "git",
    ["diff", "--name-status", "--no-renames", "--no-ext-diff", "-z", base],
    { encoding: "utf8" }
  ).split("\0")
  for (let i = 0; i < diff.length - 1; i += 2) {
    const [status = "", file = ""] = diff.slice(i, i + 2)
    const tests = testsOf(status, file)
    if (tests === undefined) {
      return yield* Console.log(
        JSON.stringify({ everything: `${file} changed (${status})` })
      )
    }
    for (const test of tests) names.add(test)
  }
  if (event === "push") names.delete(FAULTS)
  yield* Console.log(JSON.stringify([...names]))
})

await Effect.runPromise(main)
