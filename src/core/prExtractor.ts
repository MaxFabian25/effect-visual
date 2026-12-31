import type { GraphEdge, GraphNode, PrGraph } from "../schema/blocks.js"
import type { FileCategory, FileStatus, Tone } from "../schema/common.js"
import { basenamePosix, dirnamePosix, findFileImports } from "./fileImports.js"

export interface ExtractedFile {
  readonly filename: string
  readonly oldFilename?: string
  readonly status: FileStatus
  readonly category: FileCategory
  readonly additions: number
  readonly deletions: number
  readonly patch: string
}

export interface PrGraphFileInput {
  readonly filename: string
  readonly patch: string
  readonly category?: FileCategory
  readonly additions?: number
  readonly deletions?: number
}

const TEST_PATTERNS = [
  /(^|\/)__tests__\//,
  /(^|\/)tests?\//,
  /(^|\/)specs?\//,
  /\.(test|spec)\.[^/]+$/,
  /_test\.go$/,
  /(^|\/)test_[^/]+\.py$/,
  /_test\.py$/,
  /_test\.rs$/
]

const MECHANICAL_PATTERNS = [
  /(^|\/)(bun\.lockb?|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock|go\.sum|Gemfile\.lock|composer\.lock|uv\.lock)$/,
  /\.snap$/,
  /\.min\.(js|css)$/,
  /\.generated\.[^/]+$/,
  /(^|\/)(dist|build)\//,
  /\.(md|mdx|txt)$/i,
  /(^|\/)LICENSE(\.[^/]+)?$/i,
  /(^|\/)\.(gitignore|editorconfig|prettierrc.*|eslintrc.*|oxfmtrc.*|oxlintrc.*)$/,
  /(^|\/)tsconfig(\.[^/]+)?\.json$/,
  /(^|\/)\.github\//
]

export const classifyFile = (path: string): FileCategory => {
  const normalized = path.replace(/\\/g, "/")
  if (TEST_PATTERNS.some((re) => re.test(normalized))) return "tests"
  if (MECHANICAL_PATTERNS.some((re) => re.test(normalized))) return "mechanical"
  return "core"
}

const UTF8_ENCODER = new TextEncoder()
const UTF8_DECODER = new TextDecoder("utf-8")

export const unquoteGitPath = (raw: string): string => {
  if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) return raw

  const inner = raw.slice(1, -1)

  const bytes: Array<number> = []
  let i = 0

  while (i < inner.length) {
    const ch = inner[i] ?? ""
    if (ch === "\\" && i + 1 < inner.length) {
      const next = inner[i + 1] ?? ""
      // Octal escape \NNN
      if (
        next >= "0" &&
        next <= "7" &&
        i + 3 < inner.length &&
        (inner[i + 2] ?? "") >= "0" &&
        (inner[i + 2] ?? "") <= "7" &&
        (inner[i + 3] ?? "") >= "0" &&
        (inner[i + 3] ?? "") <= "7"
      ) {
        const oct = inner.slice(i + 1, i + 4)
        bytes.push(Number.parseInt(oct, 8) & 0xff)
        i += 4
        continue
      }
      switch (next) {
        case '"':
          bytes.push(0x22)
          break
        case "\\":
          bytes.push(0x5c)
          break
        case "n":
          bytes.push(0x0a)
          break
        case "r":
          bytes.push(0x0d)
          break
        case "t":
          bytes.push(0x09)
          break
        case "b":
          bytes.push(0x08)
          break
        case "f":
          bytes.push(0x0c)
          break
        case "v":
          bytes.push(0x0b)
          break
        case "a":
          bytes.push(0x07)
          break
        default: {
          for (const b of UTF8_ENCODER.encode(next)) bytes.push(b)
          break
        }
      }
      i += 2
      continue
    }

    const cp = inner.codePointAt(i)
    const step = cp !== undefined && cp > 0xffff ? 2 : 1
    const chunk = inner.slice(i, i + step)
    for (const b of UTF8_ENCODER.encode(chunk)) bytes.push(b)
    i += step
  }

  return UTF8_DECODER.decode(new Uint8Array(bytes))
}

const stripDiffPrefix = (path: string, prefix: "a/" | "b/"): string =>
  path.startsWith(prefix) ? path.slice(prefix.length) : path

const parseHeaderPath = (
  rawTail: string,
  prefix: "a/" | "b/"
): string | null => {
  // Strip optional trailing tab + timestamp (unified diff format)
  const tabIdx = rawTail.indexOf("\t")
  const trimmed = (tabIdx === -1 ? rawTail : rawTail.slice(0, tabIdx)).trim()
  if (trimmed === "/dev/null" || trimmed.length === 0) return null
  const unquoted = unquoteGitPath(trimmed)
  return stripDiffPrefix(unquoted, prefix)
}

/** The new path in a `diff --git` line, for a file that has neither `+++` nor `rename to`. */
const newPathFromHeader = (headerLine: string): string => {
  const rest = headerLine.slice("diff --git ".length)
  // Quoted form: "a/..." "b/..."
  if (rest.startsWith('"')) {
    let i = 1
    while (i < rest.length) {
      if (rest[i] === "\\") {
        i += 2
        continue
      }
      if (rest[i] === '"') break
      i += 1
    }
    return stripDiffPrefix(unquoteGitPath(rest.slice(i + 1).trim()), "b/")
  }
  // Without a rename both halves name the same file. A search for " b/" would also find a folder such as "plan b".
  const half = rest.slice((rest.length + 1) / 2)
  if (half.startsWith("b/") && rest === `a/${half.slice(2)} ${half}`)
    return half.slice(2)
  const splitIdx = rest.lastIndexOf(" b/")
  if (splitIdx !== -1) return rest.slice(splitIdx + " b/".length)
  const [aPart = "", bPart = aPart] = rest.split(" ")
  return stripDiffPrefix(bPart, "b/")
}

export const parseUnifiedDiffByFile = (
  diffText: string
): ReadonlyArray<ExtractedFile> => {
  if (diffText.trim().length === 0) return []
  const lines = diffText.split(/\r?\n/)

  const sections: Array<Array<string>> = []
  let current: Array<string> | null = null

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      current = [line]
      sections.push(current)
    } else if (current !== null) {
      current.push(line)
    }
  }

  const results: Array<ExtractedFile> = []

  for (const section of sections) {
    let status: FileStatus = "modified"
    let minusPath: string | null = null
    let plusPath: string | null = null
    let renameFrom: string | undefined
    let renameTo: string | undefined
    let inHunk = false
    const hunkLines: Array<string> = []
    let additions = 0
    let deletions = 0

    for (let i = 1; i < section.length; i += 1) {
      const line = section[i] ?? ""

      if (line.startsWith("@@")) {
        inHunk = true
        hunkLines.push(line)
        continue
      }

      if (!inHunk) {
        if (line.startsWith("new file mode ")) {
          status = "added"
        } else if (line.startsWith("deleted file mode ")) {
          status = "removed"
        } else if (line.startsWith("rename from ")) {
          status = "renamed"
          renameFrom = unquoteGitPath(line.slice("rename from ".length).trim())
        } else if (line.startsWith("rename to ")) {
          status = "renamed"
          renameTo = unquoteGitPath(line.slice("rename to ".length).trim())
        } else if (line.startsWith("--- ")) {
          const tail = line.slice(4)
          if (tail.trim() === "/dev/null") {
            status = "added"
            minusPath = null
          } else {
            minusPath = parseHeaderPath(tail, "a/")
          }
        } else if (line.startsWith("+++ ")) {
          const tail = line.slice(4)
          if (tail.trim() === "/dev/null") {
            status = "removed"
            plusPath = null
          } else {
            plusPath = parseHeaderPath(tail, "b/")
          }
        }
        continue
      }

      // Inside hunk: preserve trailing empty lines only if they aren't the final EOF split artifact
      if (i === section.length - 1 && line === "") {
        continue
      }
      hunkLines.push(line)
      if (line.startsWith("+")) additions += 1
      else if (line.startsWith("-")) deletions += 1
    }

    const filename =
      renameTo ??
      plusPath ??
      (status === "removed" ? minusPath : null) ??
      newPathFromHeader(section[0] ?? "")

    const oldFilename =
      renameFrom ??
      (minusPath !== null && minusPath !== filename ? minusPath : undefined)

    results.push({
      filename,
      ...(oldFilename !== undefined ? { oldFilename } : {}),
      status,
      category: classifyFile(filename),
      additions,
      deletions,
      patch: hunkLines.join("\n")
    })
  }

  return results
}

const categoryTone = (category: FileCategory): Tone => {
  switch (category) {
    case "core":
      return "accent"
    case "tests":
      return "ok"
    case "mechanical":
      return "default"
  }
}

export const extractFileGraph = (
  files: ReadonlyArray<PrGraphFileInput>
): PrGraph => {
  const knownFiles = new Set(files.map((f) => f.filename))
  const nodes: Array<GraphNode> = []
  const edges: Array<GraphEdge> = []
  const edgeKeys = new Set<string>()

  for (const file of files) {
    const category = file.category ?? classifyFile(file.filename)
    const stats =
      file.additions !== undefined || file.deletions !== undefined
        ? `+${file.additions ?? 0} -${file.deletions ?? 0}`
        : dirnamePosix(file.filename)

    nodes.push({
      id: file.filename,
      label: basenamePosix(file.filename),
      ...(stats.length > 0 ? { sub: stats } : {}),
      group: category,
      tone: categoryTone(category),
      path: file.filename
    })

    for (const target of findFileImports(
      file.filename,
      file.patch,
      knownFiles
    )) {
      const key = `${file.filename}->${target}`
      if (edgeKeys.has(key)) continue
      edgeKeys.add(key)
      edges.push({
        from: file.filename,
        to: target,
        label: "imports"
      })
    }
  }

  return { nodes, edges }
}
