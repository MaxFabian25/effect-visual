import { GO_STANDARD_PACKAGES } from "./goStandardPackages.js"

interface Hunk {
  /** The line that git repeats after `@@`, such as `mod tests {`. The old file had it, so it only says where the hunk lies. */
  readonly heading: string
  /** The lines of the new file. */
  readonly lines: ReadonlyArray<string>
}

/** Finds the files that `file` imports. A result can be null, repeated or the file itself. */
type FindImports = (
  file: string,
  hunks: ReadonlyArray<Hunk>,
  knownFiles: ReadonlySet<string>
) => ReadonlyArray<string | null>

export const dirnamePosix = (filePath: string): string => {
  const idx = filePath.lastIndexOf("/")
  return idx === -1 ? "" : filePath.slice(0, idx)
}

export const basenamePosix = (filePath: string): string =>
  filePath.slice(filePath.lastIndexOf("/") + 1)

const joinPosix = (...paths: ReadonlyArray<string>): string => {
  const stack: Array<string> = []
  for (const part of paths.join("/").split("/")) {
    if (part === "" || part === ".") continue
    if (part === "..") stack.pop()
    else stack.push(part)
  }
  return stack.join("/")
}

const firstKnown = (
  candidates: ReadonlyArray<string>,
  knownFiles: ReadonlySet<string>
): string | null => candidates.find((path) => knownFiles.has(path)) ?? null

const splitHunks = (patch: string): ReadonlyArray<Hunk> => {
  if (patch.length === 0) return []
  const raw = patch.split(/\r?\n/)
  const hasHunks = raw.some((line) => line.startsWith("@@"))
  const hunks: Array<Hunk> = []
  let lines: Array<string> | null = null

  if (!hasHunks) {
    lines = []
    hunks.push({ heading: "", lines })
  }
  for (const line of raw) {
    if (line.startsWith("@@")) {
      lines = []
      hunks.push({ heading: line.replace(/^@@.*?@@ ?/, ""), lines })
      continue
    }
    if (hasHunks && line.startsWith("diff ")) {
      lines = null
      continue
    }
    if (lines === null || line.startsWith("-") || line.startsWith("\\"))
      continue
    lines.push(
      line.startsWith("+") || line.startsWith(" ") ? line.slice(1) : line
    )
  }
  return hunks
}

/**
 * Strings, templates, regular expressions and comments, for the languages that write comments as `//` and `/* *\/`.
 * The first three are matched so that a comment mark inside them counts as text.
 */
const STRING_OR_COMMENT =
  /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|(?=\/)(?<=(?:^|[=(,:[!&|?{;]|=>|\breturn)\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/|\/\/.*|\/\*[\s\S]*?(?:\*\/|$)|\*\//g

const withoutComments = (code: string): string => {
  let out = ""
  let end = 0
  let sawBlockComment = false
  for (const match of code.matchAll(STRING_OR_COMMENT)) {
    const token = match[0]
    const isBlockComment = token.startsWith("/*")
    if (token === "*/") {
      // The hunk began inside this comment. After another block comment it can't have, so then the mark is code.
      if (sawBlockComment) continue
      out = ""
      sawBlockComment = true
    } else if (isBlockComment || token.startsWith("//")) {
      out += `${code.slice(end, match.index)} `
      sawBlockComment ||= isBlockComment
    } else continue
    end = match.index + token.length
  }
  return out + code.slice(end)
}

const JS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"]

const resolveJsImport = (
  fromFile: string,
  spec: string,
  knownFiles: ReadonlySet<string>
): string | null => {
  if (!spec.startsWith("./") && !spec.startsWith("../")) return null
  const target = joinPosix(dirnamePosix(fromFile), spec)
  // TypeScript writes `./b.js` for the file `b.ts`
  const stripped = target.replace(/\.(?:m?js|c?js|jsx)$/, "")
  return firstKnown(
    [
      target,
      ...(stripped === target ? [] : JS_EXTS.map((ext) => stripped + ext)),
      ...JS_EXTS.map((ext) => target + ext),
      ...JS_EXTS.map((ext) => `${target}/index${ext}`)
    ],
    knownFiles
  )
}

const JS_IMPORTS = [
  /(?:import|export)\s+(?:type\s+)?[^'"=;(){}]*?(?:\{[^{}]*\}\s*)?\bfrom\s+['"]([^'"]+)['"]/g,
  /\bimport\s+['"]([^'"]+)['"]/g,
  /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /^\s*\}\s*from\s+['"]([^'"]+)['"]/gm
]

const findJsImports: FindImports = (file, hunks, knownFiles) => {
  const code = hunks
    .map((hunk) => withoutComments(hunk.lines.join("\n")))
    .join("\n")
  return JS_IMPORTS.flatMap((re) =>
    [...code.matchAll(re)].map((match) =>
      resolveJsImport(file, match[1] ?? "", knownFiles)
    )
  )
}

/** The names in `a, b as c`, without `*`. */
const importedNames = (list: string): ReadonlyArray<string> =>
  list
    .split(",")
    .map((item) => item.trim().split(/\s+as\s+/)[0] ?? "")
    .filter((name) => name.length > 0 && name !== "*")

const PY_IMPORT =
  /^[ \t]*(?:from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]*(?:\(([^)]*)|(.+))|import[ \t]+(.+))/gm

const findPyImports: FindImports = (file, hunks, knownFiles) => {
  const resolve = (dots: number, moduleName: string): string | null => {
    const dirs = dots === 0 ? [] : dirnamePosix(file).split("/").filter(Boolean)
    const up = Math.max(0, dots - 1)
    if (up > dirs.length) return null
    const target = joinPosix(
      ...dirs.slice(0, dirs.length - up),
      ...moduleName.split(".")
    )
    return firstKnown([`${target}.py`, `${target}/__init__.py`], knownFiles)
  }

  return hunks.flatMap((hunk) => {
    const code = hunk.lines.map((line) => line.replace(/#.*$/, "")).join("\n")
    return [...code.matchAll(PY_IMPORT)].flatMap((match) => {
      const [, dotted = "", moduleName = "", inParens, onLine, modules] = match
      if (modules !== undefined)
        return importedNames(modules).map((name) => resolve(0, name))

      const dots = dotted.length
      const origin = moduleName === "" ? null : resolve(dots, moduleName)
      // Only a package has modules inside. A folder without `__init__.py` is one too.
      if (origin !== null && !origin.endsWith("/__init__.py")) return [origin]
      const prefix = moduleName === "" ? "" : `${moduleName}.`
      return [
        origin,
        ...importedNames(inParens ?? onLine ?? "").map((name) =>
          resolve(dots, prefix + name)
        )
      ]
    })
  })
}

/** A file that Cargo builds as a crate of its own, so that its modules lie beside it. */
const isRustTarget = (file: string): boolean =>
  /(?:^|\/)src\/bin\/[^/]+$/.test(file) ||
  /^(?!(?:.*\/)?src\/)(?:.*\/)?(?:tests|examples|benches)\/[^/]+$/.test(file)

/** The folder that holds the modules inside the module of this file. */
const rustModuleDir = (file: string): string =>
  isRustTarget(file) || /(?:^|\/)(?:main|lib|mod|build)\.rs$/.test(file)
    ? dirnamePosix(file)
    : file.replace(/\.rs$/i, "")

/** The folder that `crate::` starts from. */
const rustCrateDir = (
  file: string,
  knownFiles: ReadonlySet<string>
): string => {
  const program = /^(?:.*\/)?src\/bin(?:\/[^/]+(?=\/))?(?=\/)/.exec(file)
  if (program !== null) return program[0]
  if (isRustTarget(file)) return dirnamePosix(file)

  let dir = dirnamePosix(file)
  for (;;) {
    const roots = [joinPosix(dir, "main.rs"), joinPosix(dir, "lib.rs")]
    if (firstKnown(roots, knownFiles) !== null) return dir
    if (dir === "") break
    dir = dirnamePosix(dir)
  }
  const folder =
    /^(?:.*\/)?src(?=\/)/.exec(file) ??
    /^(?:.*\/)?(?:tests|examples|benches)(?=\/)/.exec(file)
  return folder?.[0] ?? ""
}

const RUST_PUB = String.raw`^\s*(?:pub(?:\([^)]*\))?\s+)?`
const RUST_INLINE_MOD = new RegExp(String.raw`${RUST_PUB}mod\s+(\w+)\s*\{`)
const RUST_MOD = new RegExp(String.raw`${RUST_PUB}mod\s+(\w+)\s*;`)
const RUST_USE = new RegExp(
  String.raw`${RUST_PUB}use\s+(crate|self|super(?:::super)*)::([\w:]+)`
)

const findRustImports: FindImports = (file, hunks, knownFiles) => {
  const fileDir = rustModuleDir(file)
  const crateDir = rustCrateDir(file, knownFiles)
  const moduleFile = (dir: string, path: string): string | null =>
    firstKnown(
      [joinPosix(dir, `${path}.rs`), joinPosix(dir, path, "mod.rs")],
      knownFiles
    )

  return hunks.flatMap((hunk) => {
    // The inline modules around the line, such as `mod tests {`. The indentation tells where one ends.
    const inline: Array<{ readonly name: string; readonly indent: number }> = []
    const code = withoutComments(hunk.lines.join("\n"))

    return [hunk.heading, ...code.split("\n")].map((line, index) => {
      const indent = line.search(/\S/)
      if (indent === -1) return null
      while ((inline.at(-1)?.indent ?? -1) >= indent) inline.pop()

      const opened = RUST_INLINE_MOD.exec(line)?.[1]
      if (opened !== undefined) {
        inline.push({ name: opened, indent })
        return null
      }
      if (index === 0) return null

      const moduleDir = joinPosix(fileDir, ...inline.map(({ name }) => name))
      const declared = RUST_MOD.exec(line)?.[1]
      if (declared !== undefined) return moduleFile(moduleDir, declared)

      const [, root, path = ""] = RUST_USE.exec(line) ?? []
      if (root === undefined) return null
      const start =
        root === "crate"
          ? crateDir
          : joinPosix(
              moduleDir,
              ...root.split("::").map((part) => (part === "super" ? ".." : ""))
            )
      // The last parts of a path can name something inside a file
      const parts = path.split("::").filter(Boolean)
      for (let length = parts.length; length >= 1; length -= 1) {
        const found = moduleFile(start, parts.slice(0, length).join("/"))
        if (found !== null && found !== file) return found
      }
      return null
    })
  })
}

const findGoImports: FindImports = (_file, hunks, knownFiles) => {
  const goFiles = [...knownFiles].filter((path) => path.endsWith(".go"))
  const packageFiles = (importPath: string): ReadonlyArray<string> => {
    if (GO_STANDARD_PACKAGES.has(importPath)) return []
    // The module's own name comes first and stands in `go.mod`, so the longest folder that ends the path is the package
    let dir = importPath
    while (dir !== "") {
      const files = goFiles.filter((path) => dirnamePosix(path) === dir)
      if (files.length > 0) return files
      const slash = dir.indexOf("/")
      dir = slash === -1 ? "" : dir.slice(slash + 1)
    }
    return []
  }

  const code = hunks
    .map((hunk) => withoutComments(hunk.lines.join("\n")))
    .join("\n")
  const found: Array<string> = []
  let inBlock = false
  for (const line of code.split("\n")) {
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
    for (const match of line.matchAll(/"([^"]+)"/g))
      found.push(...packageFiles(match[1] ?? ""))
  }
  return found
}

const LANGUAGES: ReadonlyArray<readonly [RegExp, FindImports]> = [
  [/\.(?:ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i, findJsImports],
  [/\.py$/i, findPyImports],
  [/\.rs$/i, findRustImports],
  [/\.go$/i, findGoImports]
]

/** The other known files that a file imports, as far as its patch shows them. */
export const findFileImports = (
  file: string,
  patch: string,
  knownFiles: ReadonlySet<string>
): ReadonlyArray<string> => {
  const find = LANGUAGES.find(([name]) => name.test(file))?.[1]
  if (find === undefined) return []
  const targets = new Set<string>()
  for (const target of find(file, splitHunks(patch), knownFiles))
    if (target !== null && target !== file) targets.add(target)
  return [...targets]
}
