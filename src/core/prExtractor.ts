import type { GraphEdge, GraphNode, PrGraph } from "../schema/blocks.js"
import type { FileCategory, FileStatus, Tone } from "../schema/common.js"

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

export const unquoteGitPath = (raw: string, quoted?: boolean): string => {
  const isQuoted =
    quoted ?? (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"'))
  if (!isQuoted) return raw

  const inner =
    raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')
      ? raw.slice(1, -1)
      : raw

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
      // C-style escapes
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

const parseDiffGitFallback = (
  headerLine: string
): { readonly aPath: string; readonly bPath: string } => {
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
    const first = unquoteGitPath(rest.slice(0, i + 1), true)
    const secondRaw = rest.slice(i + 1).trim()
    const second = unquoteGitPath(secondRaw)
    return {
      aPath: stripDiffPrefix(first, "a/"),
      bPath: stripDiffPrefix(second, "b/")
    }
  }
  const splitIdx = rest.lastIndexOf(" b/")
  if (splitIdx !== -1) {
    const aPart = rest.slice(0, splitIdx)
    const bPart = rest.slice(splitIdx + 1)
    return {
      aPath: stripDiffPrefix(aPart, "a/"),
      bPath: stripDiffPrefix(bPart, "b/")
    }
  }
  const parts = rest.split(" ")
  const aPart = parts[0] ?? ""
  const bPart = parts[1] ?? aPart
  return {
    aPath: stripDiffPrefix(aPart, "a/"),
    bPath: stripDiffPrefix(bPart, "b/")
  }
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
    const firstLine = section[0] ?? ""
    const fallback = parseDiffGitFallback(firstLine)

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
      fallback.bPath ??
      fallback.aPath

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

const dirnamePosix = (filePath: string): string => {
  const idx = filePath.lastIndexOf("/")
  return idx === -1 ? "" : filePath.slice(0, idx)
}

const basenamePosix = (filePath: string): string => {
  const idx = filePath.lastIndexOf("/")
  return idx === -1 ? filePath : filePath.slice(idx + 1)
}

const normalizePosixPath = (parts: ReadonlyArray<string>): string => {
  const stack: Array<string> = []
  for (const part of parts) {
    if (part === "" || part === ".") continue
    if (part === "..") {
      if (stack.length > 0) stack.pop()
    } else {
      stack.push(part)
    }
  }
  return stack.join("/")
}

const joinPosix = (baseDir: string, rel: string): string => {
  const combined = baseDir.length > 0 ? `${baseDir}/${rel}` : rel
  return normalizePosixPath(combined.split("/"))
}

const JS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"]

const resolveJsImport = (
  fromFile: string,
  spec: string,
  knownFiles: ReadonlySet<string>
): string | null => {
  if (!spec.startsWith("./") && !spec.startsWith("../")) return null
  const baseDir = dirnamePosix(fromFile)
  const rawTarget = joinPosix(baseDir, spec)
  if (knownFiles.has(rawTarget)) return rawTarget

  // Strip .js/.jsx/.mjs/.cjs extension (TS NodeNext convention)
  const stripped = rawTarget.replace(/\.(?:m?js|c?js|jsx)$/, "")
  if (stripped !== rawTarget) {
    for (const ext of JS_EXTS) {
      const candidate = `${stripped}${ext}`
      if (knownFiles.has(candidate)) return candidate
    }
  }

  for (const ext of JS_EXTS) {
    const candidate = `${rawTarget}${ext}`
    if (knownFiles.has(candidate)) return candidate
  }
  for (const ext of JS_EXTS) {
    const candidate = `${rawTarget}/index${ext}`
    if (knownFiles.has(candidate)) return candidate
  }
  return null
}

const resolvePyModulePath = (
  baseDir: string,
  dots: number,
  moduleName: string,
  knownFiles: ReadonlySet<string>
): string | null => {
  const dirParts = baseDir.length > 0 ? baseDir.split("/") : []
  const up = Math.max(0, dots - 1)
  if (up > dirParts.length) return null
  const rootParts = dirParts.slice(0, dirParts.length - up)
  const modParts = moduleName.length > 0 ? moduleName.split(".") : []
  const target = [...rootParts, ...modParts].join("/")
  if (target.length === 0) return null

  const pyFile = `${target}.py`
  if (knownFiles.has(pyFile)) return pyFile
  const initFile = `${target}/__init__.py`
  if (knownFiles.has(initFile)) return initFile
  return null
}

const extractNonDeletedCodeLines = (patch: string): ReadonlyArray<string> => {
  if (patch.length === 0) return []
  const raw = patch.split(/\r?\n/)
  const hasHunks = raw.some((l) => l.startsWith("@@"))
  let inHunk = !hasHunks
  const out: Array<string> = []

  for (const line of raw) {
    if (line.startsWith("@@")) {
      inHunk = true
      continue
    }
    if (hasHunks && line.startsWith("diff ")) {
      inHunk = false
      continue
    }
    if (!inHunk) continue
    if (line.startsWith("-") || line.startsWith("\\")) continue
    if (line.startsWith("+") || line.startsWith(" ")) {
      out.push(line.slice(1))
    } else {
      out.push(line)
    }
  }
  return out
}

const extractFileImports = (
  file: string,
  codeLines: ReadonlyArray<string>,
  knownFiles: ReadonlySet<string>
): ReadonlyArray<string> => {
  const targets = new Set<string>()
  const lower = file.toLowerCase()
  const baseDir = dirnamePosix(file)

  if (/\.(?:ts|tsx|js|jsx|mts|cts|mjs|cjs)$/.test(lower)) {
    const joined = codeLines.join("\n")
    const reFrom =
      /(?:import|export)\s+(?:type\s+)?[^'"=;(){}]*?(?:\{[^{}]*\}\s*)?\bfrom\s+['"]([^'"]+)['"]/g
    const reBare = /\bimport\s+['"]([^'"]+)['"]/g
    const reDyn = /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g
    const reClosingFrom = /^\s*\}\s*from\s+['"]([^'"]+)['"]/gm
    for (const re of [reFrom, reBare, reDyn, reClosingFrom]) {
      re.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = re.exec(joined)) !== null) {
        const spec = m[1]
        if (spec === undefined) continue
        const resolved = resolveJsImport(file, spec, knownFiles)
        if (resolved !== null && resolved !== file) targets.add(resolved)
      }
    }
    return [...targets]
  }

  if (lower.endsWith(".py")) {
    const joinedPy = codeLines
      .map((line) => line.replace(/#.*$/, ""))
      .join("\n")
    const reMultiRelFrom =
      /(?:^|\n)\s*from\s+(\.+)([A-Za-z0-9_.]*)\s+import\s*\(([\s\S]*?)\)/g
    let mm: RegExpExecArray | null
    while ((mm = reMultiRelFrom.exec(joinedPy)) !== null) {
      const dots = (mm[1] ?? "").length
      const mod = mm[2] ?? ""
      const body = mm[3] ?? ""
      if (mod.length > 0) {
        const resolved = resolvePyModulePath(baseDir, dots, mod, knownFiles)
        if (resolved !== null && resolved !== file) targets.add(resolved)
      } else {
        for (const item of body.split(",")) {
          const name =
            item
              .trim()
              .split(/\s+as\s+/)[0]
              ?.trim() ?? ""
          if (name.length === 0 || name === "*") continue
          const resolved = resolvePyModulePath(baseDir, dots, name, knownFiles)
          if (resolved !== null && resolved !== file) targets.add(resolved)
        }
      }
    }

    const reRelFrom = /^\s*from\s+(\.+)([A-Za-z0-9_.]*)\s+import\s+(.+)$/
    const reAbsFrom = /^\s*from\s+([A-Za-z0-9_.]+)\s+import\s+(.+)$/
    const reImport = /^\s*import\s+(.+)$/

    for (const line of codeLines) {
      const mRel = reRelFrom.exec(line)
      if (mRel !== null) {
        const dots = (mRel[1] ?? "").length
        const mod = mRel[2] ?? ""
        const namesPart = (mRel[3] ?? "")
          .replace(/#.*$/, "")
          .replace(/[()]/g, "")

        if (mod.length > 0) {
          const resolved = resolvePyModulePath(baseDir, dots, mod, knownFiles)
          if (resolved !== null && resolved !== file) targets.add(resolved)
        } else {
          // `from . import models` or `from . import (models, views)`
          for (const item of namesPart.split(",")) {
            const name =
              item
                .trim()
                .split(/\s+as\s+/)[0]
                ?.trim() ?? ""
            if (name.length === 0 || name === "*") continue
            const resolved = resolvePyModulePath(
              baseDir,
              dots,
              name,
              knownFiles
            )
            if (resolved !== null && resolved !== file) targets.add(resolved)
          }
        }
        continue
      }

      const mAbs = reAbsFrom.exec(line)
      if (mAbs !== null) {
        const mod = mAbs[1] ?? ""
        const resolved = resolvePyModulePath("", 0, mod, knownFiles)
        if (resolved !== null && resolved !== file) targets.add(resolved)
        continue
      }

      const mImp = reImport.exec(line)
      if (mImp !== null) {
        const namesPart = (mImp[1] ?? "").replace(/#.*$/, "")
        for (const item of namesPart.split(",")) {
          const name =
            item
              .trim()
              .split(/\s+as\s+/)[0]
              ?.trim() ?? ""
          if (name.length === 0) continue
          const resolved = resolvePyModulePath("", 0, name, knownFiles)
          if (resolved !== null && resolved !== file) targets.add(resolved)
        }
      }
    }
    return [...targets]
  }

  if (lower.endsWith(".rs")) {
    const reMod = /^\s*(?:pub\s+)?mod\s+([A-Za-z0-9_]+)\s*;/
    const reUse = /^\s*(?:pub\s+)?use\s+(crate|super|self)::([A-Za-z0-9_:]+)/

    for (const line of codeLines) {
      const mMod = reMod.exec(line)
      if (mMod !== null) {
        const modName = mMod[1] ?? ""
        for (const cand of [
          joinPosix(baseDir, `${modName}.rs`),
          joinPosix(baseDir, `${modName}/mod.rs`)
        ]) {
          if (knownFiles.has(cand) && cand !== file) targets.add(cand)
        }
        continue
      }

      const mUse = reUse.exec(line)
      if (mUse !== null) {
        const root = mUse[1] ?? ""
        const segments = (mUse[2] ?? "").split("::")
        let startDir = baseDir
        if (root === "crate") {
          startDir = file.startsWith("src/") ? "src" : ""
        } else if (root === "super") {
          startDir = dirnamePosix(baseDir)
        }

        for (let k = segments.length; k >= 1; k -= 1) {
          const sub = segments.slice(0, k).join("/")
          const c1 = joinPosix(startDir, `${sub}.rs`)
          const c2 = joinPosix(startDir, `${sub}/mod.rs`)
          if (knownFiles.has(c1) && c1 !== file) {
            targets.add(c1)
            break
          }
          if (knownFiles.has(c2) && c2 !== file) {
            targets.add(c2)
            break
          }
        }
      }
    }
    return [...targets]
  }

  if (lower.endsWith(".go")) {
    const reImport = /"([^"]+)"/g
    let inBlock = false
    for (const line of codeLines) {
      const trimmed = line.trim()
      if (trimmed.startsWith("import (")) {
        inBlock = true
        continue
      }
      if (inBlock && trimmed === ")") {
        inBlock = false
        continue
      }
      if (!inBlock && !trimmed.startsWith("import ")) continue
      reImport.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = reImport.exec(line)) !== null) {
        const pkg = m[1]
        if (pkg === undefined) continue
        for (const known of knownFiles) {
          if (known === file || !known.endsWith(".go")) continue
          const dir = dirnamePosix(known)
          if (dir.length > 0 && (pkg === dir || pkg.endsWith(`/${dir}`))) {
            targets.add(known)
          }
        }
      }
    }
    return [...targets]
  }

  return []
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

    const codeLines = extractNonDeletedCodeLines(file.patch)
    const targets = extractFileImports(file.filename, codeLines, knownFiles)
    for (const target of targets) {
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
