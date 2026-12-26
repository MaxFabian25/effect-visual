import { PrWorkbenchBlockSchema } from "../schema/blocks.js"
import type { PrFile } from "../schema/blocks.js"
import type { FileCategory } from "../schema/common.js"
import {
  BranchSourceSchema,
  PullRequestSourceSchema
} from "../schema/explanation.js"
import type { ChangedLines, ChangeSource } from "../schema/explanation.js"
import type { VisualDocument } from "../schema/index.js"
import { extractFileGraph } from "./prExtractor.js"

export interface PullRequestFacts {
  readonly repo: string
  readonly number: number
  readonly title: string
  readonly body?: string | null | undefined
  readonly url?: string | undefined
  readonly author?: string | undefined
  readonly headRef?: string | undefined
  readonly baseRef?: string | undefined
  /** GitHub's timestamps, such as "2026-12-22T11:52:09Z". */
  readonly createdAt: string
  readonly closedAt?: string | null | undefined
  readonly mergedAt?: string | null | undefined
  readonly files: ReadonlyArray<PrFile>
}

export interface BranchFacts {
  readonly branch: string
  readonly base: string
  /** The day of the last commit, as YYYY-MM-DD. */
  readonly date: string
  readonly files: ReadonlyArray<PrFile>
}

/** What a pull request on GitHub or a local branch says about itself. */
export type ChangeFacts = PullRequestFacts | BranchFacts

/* ---------- STARTER ---------- */

export const changedLines = (files: ReadonlyArray<PrFile>): ChangedLines => {
  const count = (category: FileCategory) =>
    files
      .filter((file) => file.category === category)
      .reduce((sum, file) => sum + file.additions + file.deletions, 0)
  return {
    core: count("core"),
    tests: count("tests"),
    mechanical: count("mechanical")
  }
}

const pullRequestState = (facts: PullRequestFacts) => {
  if (facts.mergedAt) return { state: "merged", at: facts.mergedAt } as const
  if (facts.closedAt) return { state: "closed", at: facts.closedAt } as const
  return { state: "open", at: facts.createdAt } as const
}

/** The input of an explanation with its facts filled in. The empty parts are for its author to write. */
export interface ExplanationStarter {
  readonly explanation: {
    readonly title: string
    readonly lead: ""
    readonly source: ChangeSource
    readonly sections: readonly []
    readonly limits: readonly []
  }
}

export const explanationStarter = (facts: ChangeFacts): ExplanationStarter => {
  const changed = changedLines(facts.files)
  const page = (title: string, source: ChangeSource): ExplanationStarter => ({
    explanation: { title, lead: "", source, sections: [], limits: [] }
  })
  if ("branch" in facts) {
    const { branch, base, date } = facts
    return page(
      `Changes on ${branch}`,
      BranchSourceSchema.make({ branch, base, date, changed })
    )
  }
  const { state, at } = pullRequestState(facts)
  return page(
    facts.title,
    PullRequestSourceSchema.make({
      repo: facts.repo,
      number: facts.number,
      url:
        facts.url ??
        `https://github.com/${facts.repo}/pull/${String(facts.number)}`,
      state,
      date: at.slice(0, 10),
      changed
    })
  )
}

/* ---------- WORKBENCH ---------- */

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
    `${String(files.length)} ${files.length === 1 ? "file" : "files"} changed (+${String(additions)} / -${String(deletions)}): ${String(core)} core, ${String(tests)} tests, ${String(mechanical)} mechanical.`
  ]
  if (extraNote !== undefined && extraNote.length > 0) {
    summary.push(extraNote)
  }
  return summary
}

const firstBodyParagraph = (body?: string | null): string | undefined => {
  if (body === undefined || body === null) return undefined
  const first = body
    // Code blocks and code spans stay. Headings go, and so do the comments that
    // GitHub hides: an unclosed one hides the rest.
    .replace(
      /^ {0,3}(`{3,}|~{3,})[\s\S]*?(?:^ {0,3}\1|(?![\s\S]))|(`+)(?:(?!\n\s*\n)[\s\S])*?\2|<!--[\s\S]*?(?:-->|(?![\s\S]))|^#{1,6}(?:[ \t].*)?$/gm,
      (part) => (/^ *[`~]/.test(part) ? part.replace(/\n\s*\n/g, "\n") : "")
    )
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .find((p) => p.length > 0)
  if (first === undefined) return undefined
  return first.length > 240 ? `${first.slice(0, 237)}...` : first
}

export const workbenchDocument = (facts: ChangeFacts): VisualDocument => {
  const { files } = facts
  const graph = extractFileGraph(files)
  if ("branch" in facts) {
    const { branch, base } = facts
    const title = `Local diff: ${branch} vs ${base}`
    return {
      title,
      subtitle: `${branch} against ${base}`,
      blocks: [
        PrWorkbenchBlockSchema.make({
          title,
          subtitle: `Base: ${base}`,
          branch: `${branch} -> ${base}`,
          summary: buildSummaryBullets(files),
          graph,
          files
        })
      ]
    }
  }

  const { repo, number, author, headRef, baseRef, url } = facts
  const branch =
    headRef !== undefined && baseRef !== undefined
      ? `${headRef} -> ${baseRef}`
      : headRef
  const title = `PR #${String(number)}: ${facts.title}`
  return {
    title,
    subtitle: `${repo} #${String(number)}`,
    blocks: [
      PrWorkbenchBlockSchema.make({
        title,
        subtitle: repo,
        ...(author !== undefined ? { author } : {}),
        ...(branch !== undefined ? { branch } : {}),
        ...(url !== undefined ? { url } : {}),
        summary: buildSummaryBullets(files, firstBodyParagraph(facts.body)),
        graph,
        files
      })
    ]
  }
}
