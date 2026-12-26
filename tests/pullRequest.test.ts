import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import {
  explanationStarter,
  workbenchDocument
} from "../src/core/pullRequest.js"
import type { PullRequestFacts } from "../src/core/pullRequest.js"
import {
  BranchSourceSchema,
  PullRequestSourceSchema
} from "../src/schema/explanation.js"
import { PrWorkbenchBlockSchema } from "../src/schema/index.js"

const CLI = join(import.meta.dir, "../src/cli/index.ts")

const inFolder = async (use: (dir: string) => Promise<void>) => {
  const dir = await mkdtemp(join(tmpdir(), "ev-pr-"))
  try {
    await use(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const run = (command: ReadonlyArray<string>, cwd: string, path = "") => {
  const { exitCode, stdout, stderr } = Bun.spawnSync([...command], {
    cwd,
    env: { ...process.env, PATH: `${path}${delimiter}${process.env.PATH}` }
  })
  return {
    exitCode,
    stdout: stdout.toString(),
    stderr: stderr.toString()
  }
}
const pr = (cwd: string, args: ReadonlyArray<string>, path?: string) =>
  run([process.execPath, CLI, "pr", ...args], cwd, path)
const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await readFile(file, "utf8"))

/* ---------- FACTS ---------- */

const facts: PullRequestFacts = {
  repo: "example/shop",
  number: 12,
  title: "Check before the change",
  url: "https://github.com/example/shop/pull/12",
  createdAt: "2026-03-01T08:00:00Z",
  files: []
}

test.each([
  ["open", "2026-03-01", {}],
  [
    "closed",
    "2026-03-02",
    { closedAt: "2026-03-02T23:59:59Z", mergedAt: null }
  ],
  [
    "merged",
    "2026-03-03",
    { closedAt: "2026-03-04T08:00:00Z", mergedAt: "2026-03-03T08:00:00Z" }
  ]
])("a pull request that is %s has the date %s", (state, date, times) => {
  const { source } = explanationStarter({ ...facts, ...times }).explanation
  expect(source).toMatchObject({ state, date })
})

test.each([
  [
    "a template's comment with a blank line in it",
    "<!--\nThanks!\n\nFill this in.\n-->\n\nFixes the retry loop."
  ],
  ["a comment right above the text", "<!-- why -->\nFixes the retry loop."],
  ["a heading", "## Why\n\nFixes the retry loop.\n\nCloses #4."]
])("the summary skips %s", (_, body) => {
  const [block] = workbenchDocument({ ...facts, body }).blocks
  expect(block).toMatchObject({
    summary: [expect.any(String), "Fixes the retry loop."]
  })
})

test("the summary keeps a comment that is shown as code", () => {
  const body = "Accepts `<!-- skip -->` in a page. <!-- why -->\n\nCloses #4."
  const [block] = workbenchDocument({ ...facts, body }).blocks
  expect(block).toMatchObject({
    summary: [expect.any(String), "Accepts `<!-- skip -->` in a page."]
  })
})

test.each(["```", "~~~"])(
  "the summary keeps a code block between %s whole",
  (fence) => {
    const code = `${fence}md\n## Title\n\n<!-- skip -->\n${fence}`
    const body = `## Why\n\n${code}\n\nCloses #4.`
    const [block] = workbenchDocument({ ...facts, body }).blocks
    expect(block).toMatchObject({
      summary: [
        expect.any(String),
        `${fence}md ## Title <!-- skip --> ${fence}`
      ]
    })
  }
)

test("a stray backtick keeps no heading in the summary", () => {
  const body = "## The ` key\n\n## Why\n\nTypes a ` in a field."
  const [block] = workbenchDocument({ ...facts, body }).blocks
  expect(block).toMatchObject({
    summary: [expect.any(String), "Types a ` in a field."]
  })
})

/* ---------- GITHUB ---------- */

const PATCH = "@@ -1 +1,2 @@\n-old\n+new\n+more"
const ANSWERS = {
  "repos/example/shop/pulls/12": {
    number: 12,
    title: "Check before the change",
    body: "The halves are checked first.\n\nDetails.",
    html_url: "https://github.com/example/shop/pull/12",
    state: "closed",
    created_at: "2026-03-01T08:00:00Z",
    closed_at: "2026-03-04T08:00:00Z",
    merged_at: "2026-03-04T08:00:00Z",
    user: { login: "sam" },
    head: { ref: "feat/check" },
    base: { ref: "main" }
  },
  "repos/example/shop/pulls/12/files": [
    [
      {
        filename: "src/a.ts",
        status: "modified",
        additions: 2,
        deletions: 1,
        patch: PATCH
      },
      {
        filename: "src/b.ts",
        status: "added",
        additions: 30,
        deletions: 0,
        patch: PATCH
      }
    ],
    [
      {
        filename: "tests/a.test.ts",
        status: "added",
        additions: 40,
        deletions: 0,
        patch: PATCH
      },
      {
        filename: "README.md",
        status: "modified",
        additions: 3,
        deletions: 4,
        patch: PATCH
      }
    ]
  ],
  "repos/example/shop/pulls/12/comments": [
    [
      {
        path: "src/a.ts",
        line: 2,
        side: "RIGHT",
        body: "Why?",
        user: { login: "kim" }
      },
      {
        path: "src/a.ts",
        line: null,
        original_line: 1,
        side: "RIGHT",
        body: "Outdated",
        user: { login: "kim" }
      }
    ]
  ]
}

/** Puts a `gh` first on the path that gives the answers above and notes what it was asked. The folder `shop` belongs to `example/shop`. */
const withGithub = (use: (dir: string, bin: string) => Promise<void>) =>
  inFolder(async (dir) => {
    const bin = join(dir, "bin")
    await mkdir(bin)
    await writeFile(
      join(bin, "gh"),
      `#!${process.execPath}
import { appendFileSync } from "node:fs"
const asked = process.argv.at(-1)
appendFileSync(${JSON.stringify(join(dir, "asked.log"))}, asked + "\\n")
if (asked === ".nameWithOwner") {
  if (process.cwd().endsWith("shop")) console.log("example/shop")
  else process.exit(1)
} else console.log(JSON.stringify(${JSON.stringify(ANSWERS)}[asked]))
`,
      { mode: 0o755 }
    )
    await use(dir, bin)
  })

const PULL_REQUEST = [
  "--pr",
  "12",
  "--repo",
  "example/shop",
  "--out-spec",
  "spec.json"
]

test("pr writes a starter from GitHub's facts, without asking for comments", () =>
  withGithub(async (dir, bin) => {
    const { exitCode, stdout } = pr(dir, PULL_REQUEST, bin)
    expect(exitCode).toBe(0)
    expect(stdout).toContain(
      "33 lines of code changed, so the page may have up to 2 sections and 320 words."
    )
    expect(await readJson(join(dir, "spec.json"))).toEqual({
      explanation: {
        title: "Check before the change",
        lead: "",
        source: PullRequestSourceSchema.make({
          repo: "example/shop",
          number: 12,
          url: "https://github.com/example/shop/pull/12",
          state: "merged",
          date: "2026-03-04",
          changed: { core: 33, tests: 40, mechanical: 7 }
        }),
        sections: [],
        limits: []
      }
    })
    expect(await readFile(join(dir, "asked.log"), "utf8")).not.toContain(
      "comments"
    )
  }))

test("--cwd names the repository of a pull request by its folder", () =>
  withGithub(async (dir, bin) => {
    await mkdir(join(dir, "shop"))
    const args = ["--pr", "12", "--cwd", "shop", "--out-spec", "spec.json"]
    expect(pr(dir, args, bin).exitCode).toBe(0)
    expect(await readJson(join(dir, "spec.json"))).toMatchObject({
      explanation: { source: { repo: "example/shop" } }
    })
  }))

test("--workbench writes the interactive page's input, with its comments", () =>
  withGithub(async (dir, bin) => {
    const { exitCode } = pr(
      dir,
      [...PULL_REQUEST, "--workbench", "--mode", "t3"],
      bin
    )
    expect(exitCode).toBe(0)
    const file = { patch: PATCH }
    const node = (path: string, sub: string, group: string, tone: string) => ({
      id: path,
      label: path.split("/").at(-1),
      sub,
      group,
      tone,
      path
    })
    expect(await readJson(join(dir, "spec.json"))).toEqual({
      title: "PR #12: Check before the change",
      subtitle: "example/shop #12",
      mode: "t3",
      blocks: [
        {
          ...PrWorkbenchBlockSchema.make({
            title: "PR #12: Check before the change",
            subtitle: "example/shop",
            author: "sam",
            branch: "feat/check -> main",
            url: "https://github.com/example/shop/pull/12",
            summary: [
              "4 files changed (+75 / -5): 2 core, 1 tests, 1 mechanical.",
              "The halves are checked first."
            ],
            files: [
              {
                ...file,
                filename: "src/a.ts",
                lang: "ts",
                category: "core",
                status: "modified",
                additions: 2,
                deletions: 1,
                comments: [
                  { line: 2, side: "new", author: "kim", text: "Why?" },
                  { side: "new", author: "kim", text: "Outdated" }
                ]
              },
              {
                ...file,
                filename: "src/b.ts",
                lang: "ts",
                category: "core",
                status: "added",
                additions: 30,
                deletions: 0
              },
              {
                ...file,
                filename: "tests/a.test.ts",
                lang: "ts",
                category: "tests",
                status: "added",
                additions: 40,
                deletions: 0
              },
              {
                ...file,
                filename: "README.md",
                category: "mechanical",
                status: "modified",
                additions: 3,
                deletions: 4
              }
            ]
          }),
          graph: {
            nodes: [
              node("src/a.ts", "+2 -1", "core", "accent"),
              node("src/b.ts", "+30 -0", "core", "accent"),
              node("tests/a.test.ts", "+40 -0", "tests", "ok"),
              node("README.md", "+3 -4", "mechanical", "default")
            ],
            edges: []
          }
        }
      ]
    })
  }))

/* ---------- LOCAL BRANCH ---------- */

const withRepository = (use: (dir: string) => Promise<void>) =>
  inFolder(async (dir) => {
    const git = (...args: ReadonlyArray<string>) => {
      const { exitCode, stderr } = run(
        [
          "git",
          "-c",
          "user.name=Sam",
          "-c",
          "user.email=sam@example.com",
          ...args
        ],
        dir
      )
      if (exitCode !== 0) throw new Error(stderr)
    }
    git("init", "-q", "-b", "main")
    await writeFile(join(dir, "a.ts"), "one\ntwo\n")
    git("add", ".")
    git("commit", "-q", "-m", "First")
    git("checkout", "-q", "-b", "feat/check")
    await writeFile(join(dir, "a.ts"), "one\n2\nthree\n")
    git("add", ".")
    git("commit", "-q", "-m", "Second")
    await use(dir)
  })

const LOCAL = ["--local", "--base", "main", "--out-spec", "spec.json"]

test("a local branch gives a starter, which can't be compiled before it is written", () =>
  withRepository(async (dir) => {
    expect(pr(dir, LOCAL).exitCode).toBe(0)
    const day = run(["git", "log", "-1", "--format=%cs"], dir).stdout.trim()
    expect(await readJson(join(dir, "spec.json"))).toEqual({
      explanation: {
        title: "Changes on feat/check",
        lead: "",
        source: BranchSourceSchema.make({
          branch: "feat/check",
          base: "main",
          date: day,
          changed: { core: 3, tests: 0, mechanical: 0 }
        }),
        sections: [],
        limits: []
      }
    })
    const { exitCode, stderr } = run(
      [
        process.execPath,
        CLI,
        "compile",
        "--input",
        "spec.json",
        "--output",
        "page.html"
      ],
      dir
    )
    expect(exitCode).toBe(1)
    for (const message of [
      "Write the lead.",
      "Write at least one section. Give it a heading, a text and a figure.",
      "Write one to three limits."
    ])
      expect(stderr).toContain(message)
  }))

test("a base without a common commit is refused, and not compared with uncommitted edits", () =>
  withRepository(async (dir) => {
    run(["git", "checkout", "-q", "--orphan", "alone"], dir)
    const args = ["-c", "user.name=Sam", "-c", "user.email=sam@example.com"]
    run(["git", ...args, "commit", "-q", "-m", "Alone"], dir)
    const { exitCode, stderr } = pr(dir, LOCAL)
    expect(exitCode).toBe(1)
    expect(stderr).toContain("no merge base")
  }))

test("--workbench compiles a local branch, and its options need it", () =>
  withRepository(async (dir) => {
    const extra = ["--compile", "page.html", "--style", "vega"]
    const { exitCode, stdout } = pr(dir, [...LOCAL, "--workbench", ...extra])
    expect(exitCode).toBe(0)
    expect(stdout).toContain("Compiled page.html")
    expect(await readJson(join(dir, "spec.json"))).toMatchObject({
      title: "Local diff: feat/check vs main",
      subtitle: "feat/check against main",
      style: "vega"
    })
    for (const option of [
      ["--compile", "page.html"],
      ["--style", "vega"],
      ["--mode", "t3"]
    ]) {
      const refused = pr(dir, [...LOCAL, ...option])
      expect(refused.exitCode).toBe(1)
      expect(refused.stderr).toContain(`${option[0] ?? ""} needs --workbench`)
    }
  }))
