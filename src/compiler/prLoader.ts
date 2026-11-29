import { Effect, Schema } from "effect"
import {
  classifyFile,
  extractFileGraph,
  parseUnifiedDiffByFile
} from "../core/prExtractor.js"
import { detectLangFromPath } from "../core/syntax.js"
import { PrSourceError } from "../errors.js"
import { PrWorkbenchBlockSchema } from "../schema/blocks.js"
import type { DiffComment, PrFile, PrWorkbenchBlock } from "../schema/blocks.js"
import type { FileStatus } from "../schema/common.js"
import type { VisualDocument } from "../schema/index.js"

export interface ParsedPrRef {
  readonly number: number
  readonly repo?: string
}

const openStruct = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [
    Schema.Record(Schema.String, Schema.Unknown)
  ])

const GithubUserSchema = openStruct({
  login: Schema.optional(Schema.String)
})

const GithubBranchRefSchema = openStruct({
  ref: Schema.optional(Schema.String)
})

const GithubPrMetaSchema = openStruct({
  number: Schema.Finite,
  title: Schema.String,
  body: Schema.optional(Schema.NullOr(Schema.String)),
  html_url: Schema.optional(Schema.String),
  user: Schema.optional(Schema.NullOr(GithubUserSchema)),
  head: Schema.optional(GithubBranchRefSchema),
  base: Schema.optional(GithubBranchRefSchema)
})

const GithubPrFileSchema = openStruct({
  filename: Schema.String,
  status: Schema.optional(Schema.String),
  additions: Schema.optional(Schema.Finite),
  deletions: Schema.optional(Schema.Finite),
  patch: Schema.optional(Schema.String)
})

const GithubPrCommentSchema = openStruct({
  path: Schema.String,
  line: Schema.optional(Schema.NullOr(Schema.Finite)),
  original_line: Schema.optional(Schema.NullOr(Schema.Finite)),
  side: Schema.optional(Schema.NullOr(Schema.String)),
  body: Schema.String,
  user: Schema.optional(Schema.NullOr(GithubUserSchema))
})

const SlurpedFilesSchema = Schema.Array(Schema.Array(GithubPrFileSchema))
const SlurpedCommentsSchema = Schema.Array(Schema.Array(GithubPrCommentSchema))

const decodePrMeta = Schema.decodeUnknownSync(GithubPrMetaSchema, {
  onExcessProperty: "error"
})
const decodeSlurpedFiles = Schema.decodeUnknownSync(SlurpedFilesSchema, {
  onExcessProperty: "error"
})
const decodeSlurpedComments = Schema.decodeUnknownSync(SlurpedCommentsSchema, {
  onExcessProperty: "error"
})

interface SpawnOutput {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

const spawnCommand = (
  cmd: ReadonlyArray<string>,
  cwd?: string
): Effect.Effect<SpawnOutput, PrSourceError> => {
  const commandLabel = cmd.join(" ")
  return Effect.tryPromise({
    try: async (signal) => {
      const proc = Bun.spawn([...cmd], {
        ...(cwd !== undefined ? { cwd } : {}),
        stdout: "pipe",
        stderr: "pipe"
      })
      const onAbort = () => {
        try {
          proc.kill()
        } catch {
          // Process already exited.
        }
      }
      signal.addEventListener("abort", onAbort, { once: true })
      try {
        const [stdout, stderr, exitCode] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
          proc.exited
        ])
        return { exitCode, stdout, stderr }
      } finally {
        signal.removeEventListener("abort", onAbort)
      }
    },
    catch: (error) =>
      new PrSourceError({
        command: commandLabel,
        message: error instanceof Error ? error.message : String(error)
      })
  })
}

const runCheckedCommand = (
  cmd: ReadonlyArray<string>,
  cwd?: string
): Effect.Effect<string, PrSourceError> =>
  Effect.gen(function* () {
    const res = yield* spawnCommand(cmd, cwd)
    if (res.exitCode !== 0) {
      const detail = (res.stderr.trim() || res.stdout.trim()).slice(0, 600)
      return yield* new PrSourceError({
        command: cmd.join(" "),
        message:
          detail.length > 0
            ? detail
            : `Command exited with code ${String(res.exitCode)}`
      })
    }
    return res.stdout
  })

const GITHUB_PR_URL_RE =
  /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/(\d+)(?:[/?#].*)?$/i
const PR_NUM_RE = /^#?(\d+)$/

export const parsePrRef = (
  prArg: string,
  repoArg?: string
): Effect.Effect<ParsedPrRef, PrSourceError> => {
  const trimmed = prArg.trim()
  const urlMatch = GITHUB_PR_URL_RE.exec(trimmed)
  if (urlMatch !== null) {
    const repo = urlMatch[1]
    const num = Number.parseInt(urlMatch[2] ?? "", 10)
    if (repo !== undefined && Number.isSafeInteger(num) && num > 0) {
      return Effect.succeed({ number: num, repo })
    }
  }

  const numMatch = PR_NUM_RE.exec(trimmed)
  if (numMatch !== null) {
    const num = Number.parseInt(numMatch[1] ?? "", 10)
    if (Number.isSafeInteger(num) && num > 0) {
      const cleanRepo = repoArg?.trim()
      return Effect.succeed({
        number: num,
        ...(cleanRepo !== undefined && cleanRepo.length > 0
          ? { repo: cleanRepo }
          : {})
      })
    }
  }

  return Effect.fail(
    new PrSourceError({
      command: "parsePrRef",
      message: `Invalid PR reference "${prArg}". Expected "#123", "123", or "https://github.com/owner/repo/pull/123".`
    })
  )
}

const normalizeGithubStatus = (raw?: string): FileStatus => {
  switch (raw) {
    case "added":
      return "added"
    case "removed":
      return "removed"
    case "renamed":
      return "renamed"
    case undefined:
    default:
      return "modified"
  }
}

const parseJsonDecode = <T>(
  raw: string,
  decode: (input: unknown) => T,
  command: string
): Effect.Effect<T, PrSourceError> =>
  Effect.try({
    try: () => {
      const parsed: unknown = JSON.parse(raw)
      return decode(parsed)
    },
    catch: (error) =>
      new PrSourceError({
        command,
        message: error instanceof Error ? error.message : String(error)
      })
  })

const buildSummaryBullets = (
  files: ReadonlyArray<PrFile>,
  extraNote?: string
): ReadonlyArray<string> => {
  let additions = 0
  let deletions = 0
  let core = 0
  let tests = 0
  let mechanical = 0
  for (const file of files) {
    additions += file.additions
    deletions += file.deletions
    if (file.category === "core") core += 1
    else if (file.category === "tests") tests += 1
    else mechanical += 1
  }
  const summary: Array<string> = [
    `${String(files.length)} files changed (+${String(additions)} / -${String(deletions)}): ${String(core)} core, ${String(tests)} tests, ${String(mechanical)} mechanical.`
  ]
  if (extraNote !== undefined && extraNote.length > 0) {
    summary.push(extraNote)
  }
  return summary
}

const firstBodyParagraph = (body?: string | null): string | undefined => {
  if (body === undefined || body === null) return undefined
  const first = body
    .split(/\r?\n\r?\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .find((p) => p.length > 0 && !p.startsWith("<!--"))
  if (first === undefined) return undefined
  return first.length > 240 ? `${first.slice(0, 237)}...` : first
}

export const fetchGithubPr = (
  prArg: string,
  repoArg?: string
): Effect.Effect<VisualDocument, PrSourceError> =>
  Effect.gen(function* () {
    const ref = yield* parsePrRef(prArg, repoArg)
    const repo =
      ref.repo ??
      (yield* runCheckedCommand([
        "gh",
        "repo",
        "view",
        "--json",
        "nameWithOwner",
        "--jq",
        ".nameWithOwner"
      ])).trim()

    if (repo.length === 0) {
      return yield* new PrSourceError({
        command: "gh repo view",
        message:
          "Could not determine GitHub repository. Pass --repo owner/repo."
      })
    }

    const metaCmd = ["gh", "api", `repos/${repo}/pulls/${String(ref.number)}`]
    const filesCmd = [
      "gh",
      "api",
      "--paginate",
      "--slurp",
      `repos/${repo}/pulls/${String(ref.number)}/files`
    ]
    const commentsCmd = [
      "gh",
      "api",
      "--paginate",
      "--slurp",
      `repos/${repo}/pulls/${String(ref.number)}/comments`
    ]

    const [metaRaw, filesRaw, commentsRaw] = yield* Effect.all(
      [
        runCheckedCommand(metaCmd),
        runCheckedCommand(filesCmd),
        runCheckedCommand(commentsCmd)
      ],
      { concurrency: 3 }
    )

    const meta = yield* parseJsonDecode(
      metaRaw,
      decodePrMeta,
      metaCmd.join(" ")
    )
    const filePages = yield* parseJsonDecode(
      filesRaw,
      decodeSlurpedFiles,
      filesCmd.join(" ")
    )
    const commentPages = yield* parseJsonDecode(
      commentsRaw,
      decodeSlurpedComments,
      commentsCmd.join(" ")
    )

    const commentsByPath = new Map<string, Array<DiffComment>>()
    for (const page of commentPages) {
      for (const item of page) {
        const line = item.line ?? item.original_line ?? 1
        const side: "old" | "new" = item.side === "LEFT" ? "old" : "new"
        const author = item.user?.login
        const comment: DiffComment = {
          line,
          side,
          ...(author !== undefined ? { author } : {}),
          text: item.body
        }
        const existing = commentsByPath.get(item.path)
        if (existing !== undefined) {
          existing.push(comment)
        } else {
          commentsByPath.set(item.path, [comment])
        }
      }
    }

    const prFiles: Array<PrFile> = []
    for (const page of filePages) {
      for (const file of page) {
        const lang = detectLangFromPath(file.filename)
        const fileComments = commentsByPath.get(file.filename)
        prFiles.push({
          filename: file.filename,
          category: classifyFile(file.filename),
          status: normalizeGithubStatus(file.status),
          additions: file.additions ?? 0,
          deletions: file.deletions ?? 0,
          ...(lang.length > 0 ? { lang } : {}),
          patch: file.patch ?? "",
          ...(fileComments !== undefined && fileComments.length > 0
            ? { comments: fileComments }
            : {})
        })
      }
    }

    const graph = extractFileGraph(prFiles)
    const author = meta.user?.login
    const headRef = meta.head?.ref
    const baseRef = meta.base?.ref
    const branch =
      headRef !== undefined && baseRef !== undefined
        ? `${headRef} -> ${baseRef}`
        : headRef
    const url = meta.html_url
    const title = `PR #${String(meta.number)}: ${meta.title}`

    const block: PrWorkbenchBlock = PrWorkbenchBlockSchema.make({
      title,
      subtitle: repo,
      ...(author !== undefined ? { author } : {}),
      ...(branch !== undefined ? { branch } : {}),
      ...(url !== undefined ? { url } : {}),
      summary: buildSummaryBullets(prFiles, firstBodyParagraph(meta.body)),
      graph,
      files: prFiles
    })

    return {
      title,
      subtitle: `${repo} #${String(meta.number)}`,
      blocks: [block]
    }
  })

export const fetchLocalBranch = (
  base = "origin/main",
  cwd?: string
): Effect.Effect<VisualDocument, PrSourceError> =>
  Effect.gen(function* () {
    const commonArgs = [
      "git",
      "-c",
      "core.quotePath=false",
      "diff",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      "--no-ext-diff",
      "--no-color"
    ]

    const tripleDotRes = yield* spawnCommand(
      [...commonArgs, `${base}...HEAD`],
      cwd
    )

    let diffText: string
    if (tripleDotRes.exitCode === 0) {
      diffText = tripleDotRes.stdout
    } else {
      diffText = yield* runCheckedCommand([...commonArgs, base], cwd)
    }

    const branchRes = yield* spawnCommand(
      ["git", "rev-parse", "--abbrev-ref", "HEAD"],
      cwd
    )
    const headBranch =
      branchRes.exitCode === 0 && branchRes.stdout.trim().length > 0
        ? branchRes.stdout.trim()
        : "HEAD"

    const extracted = parseUnifiedDiffByFile(diffText)
    const prFiles: Array<PrFile> = extracted.map((file) => {
      const lang = detectLangFromPath(file.filename)
      return {
        filename: file.filename,
        category: file.category,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        ...(lang.length > 0 ? { lang } : {}),
        patch: file.patch
      }
    })

    const graph = extractFileGraph(prFiles)
    const title = `Local diff: ${headBranch} vs ${base}`

    const block: PrWorkbenchBlock = PrWorkbenchBlockSchema.make({
      title,
      subtitle: `Base: ${base}`,
      branch: `${headBranch} -> ${base}`,
      summary: buildSummaryBullets(prFiles),
      graph,
      files: prFiles
    })

    return {
      title,
      subtitle: `${headBranch} against ${base}`,
      blocks: [block]
    }
  })
