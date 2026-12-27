import { Data, Predicate } from "effect"
import type { DiffComment } from "../schema/blocks.js"

export type DiffRowKind = "hunk" | "add" | "del" | "ctx" | "meta"

export interface DiffLineRow {
  readonly _tag: "Line"
  readonly kind: DiffRowKind
  readonly text: string
  readonly oldLine?: number
  readonly newLine?: number
  readonly moved?: boolean
  readonly isImport?: boolean
  readonly comments?: ReadonlyArray<DiffComment>
}

export interface DiffFoldedRow {
  readonly _tag: "Folded"
  readonly count: number
}

export type DiffRow = DiffLineRow | DiffFoldedRow

export const DiffRow = Data.taggedEnum<DiffRow>()

export interface ParsedDiff {
  readonly rows: ReadonlyArray<DiffRow>
  readonly additions: number
  readonly deletions: number
  readonly movedCount: number
  readonly foldedImportLines: number
  /** Comments whose line isn't in the patch. */
  readonly unplacedComments: ReadonlyArray<DiffComment>
}

export interface ParseDiffOptions {
  readonly hideImports?: boolean
  readonly hideWhitespace?: boolean
  readonly comments?: ReadonlyArray<DiffComment>
}

export interface SplitDiffCell {
  readonly kind: "add" | "del" | "ctx" | "empty"
  readonly text: string
  readonly line?: number
  readonly moved?: boolean
  readonly comments?: ReadonlyArray<DiffComment>
}

export type SplitDiffRow =
  | { readonly _tag: "Hunk"; readonly text: string }
  | { readonly _tag: "Folded"; readonly count: number }
  | { readonly _tag: "Meta"; readonly text: string }
  | {
      readonly _tag: "Pair"
      readonly left: SplitDiffCell
      readonly right: SplitDiffCell
    }

export const SplitDiffRow = Data.taggedEnum<SplitDiffRow>()

const isLineRow = Predicate.isTagged("Line")
const isFoldedRow = Predicate.isTagged("Folded")

interface RawEntry {
  kind: DiffRowKind
  text: string
  oldStart?: number
  newStart?: number
}

const HUNK_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/
/** `import.meta` and `import("./a.js")` run in place, while Go's `import (` opens a list. A `use` ends in `;`, or opens a list. */
const IMPORT_RE =
  /^\s*(?:import\b(?!\s*(?:\.(?!\s*["`])|\(\s*\S))|export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\b|from\s+[.\w]+\s+import\b|use\s+(?:(?:function|const)\s+)?[\w:\\]+\*?(?:\s+as\s+\w+)?\s*[;{,]|extern\s+crate\b|#include\s*[<"]|(?:const|let|var)\s+[^=]+=\s*require\s*\()/

const isImportLine = (text: string): boolean => IMPORT_RE.test(text)

const stripWhitespace = (text: string): string => text.replace(/\s+/g, "")

const normalizeForShingle = (text: string): string =>
  text.trim().replace(/\s+/g, " ")

const hasAlnum = (text: string): boolean => /[A-Za-z0-9]/.test(text)

const collapseWhitespacePairs = (
  entries: ReadonlyArray<RawEntry>
): Array<RawEntry> => {
  const out: Array<RawEntry> = []
  let i = 0
  while (i < entries.length) {
    const cur = entries[i]
    if (cur === undefined) break

    if (cur.kind !== "del") {
      out.push(cur)
      i += 1
      continue
    }

    const delStart = i
    while (i < entries.length && entries[i]?.kind === "del") {
      i += 1
    }
    const delEnd = i
    const addStart = i
    while (i < entries.length && entries[i]?.kind === "add") {
      i += 1
    }
    const addEnd = i

    const delCount = delEnd - delStart
    const addCount = addEnd - addStart

    if (delCount > 0 && delCount === addCount) {
      let allWsOnly = true
      for (let k = 0; k < delCount; k += 1) {
        const d = entries[delStart + k]
        const a = entries[addStart + k]
        if (
          d === undefined ||
          a === undefined ||
          stripWhitespace(d.text) !== stripWhitespace(a.text)
        ) {
          allWsOnly = false
          break
        }
      }
      if (allWsOnly) {
        for (let k = 0; k < addCount; k += 1) {
          const a = entries[addStart + k]
          if (a !== undefined) {
            out.push({ kind: "ctx", text: a.text })
          }
        }
        continue
      }
    }

    for (let k = delStart; k < addEnd; k += 1) {
      const e = entries[k]
      if (e !== undefined) out.push(e)
    }
  }
  return out
}

const detectMoves = (
  lines: ReadonlyArray<DiffLineRow>
): ReadonlySet<number> => {
  const delIndices: Array<number> = []
  const addIndices: Array<number> = []

  for (let i = 0; i < lines.length; i += 1) {
    const row = lines[i]
    if (row === undefined) continue
    if (row.kind === "del") delIndices.push(i)
    else if (row.kind === "add") addIndices.push(i)
  }

  const moved = new Set<number>()
  if (delIndices.length + addIndices.length > 1500) {
    return moved
  }
  if (delIndices.length < 3 || addIndices.length < 3) {
    return moved
  }

  const normText = lines.map((l) => normalizeForShingle(l.text))
  const alnumFlag = lines.map((l) => hasAlnum(l.text))

  // Index 3-line contiguous deleted shingles
  const delShingles = new Map<string, Array<number>>()
  for (let i = 0; i + 2 < lines.length; i += 1) {
    const r0 = lines[i]
    const r1 = lines[i + 1]
    const r2 = lines[i + 2]
    if (
      r0 === undefined ||
      r1 === undefined ||
      r2 === undefined ||
      r0.kind !== "del" ||
      r1.kind !== "del" ||
      r2.kind !== "del"
    ) {
      continue
    }
    const alnumCount =
      (alnumFlag[i] ? 1 : 0) +
      (alnumFlag[i + 1] ? 1 : 0) +
      (alnumFlag[i + 2] ? 1 : 0)
    if (alnumCount < 2) continue

    const key = `${normText[i] ?? ""}\0${normText[i + 1] ?? ""}\0${normText[i + 2] ?? ""}`
    let list = delShingles.get(key)
    if (list === undefined) {
      list = []
      delShingles.set(key, list)
    }
    list.push(i)
  }

  if (delShingles.size === 0) return moved

  // Match 3-line contiguous added shingles in O(N)
  const usedDelStart = new Set<number>()
  for (let i = 0; i + 2 < lines.length; i += 1) {
    const r0 = lines[i]
    const r1 = lines[i + 1]
    const r2 = lines[i + 2]
    if (
      r0 === undefined ||
      r1 === undefined ||
      r2 === undefined ||
      r0.kind !== "add" ||
      r1.kind !== "add" ||
      r2.kind !== "add"
    ) {
      continue
    }
    const alnumCount =
      (alnumFlag[i] ? 1 : 0) +
      (alnumFlag[i + 1] ? 1 : 0) +
      (alnumFlag[i + 2] ? 1 : 0)
    if (alnumCount < 2) continue

    const key = `${normText[i] ?? ""}\0${normText[i + 1] ?? ""}\0${normText[i + 2] ?? ""}`
    const matches = delShingles.get(key)
    if (matches === undefined) continue

    let matchedDelStart: number | undefined
    for (const candidate of matches) {
      if (!usedDelStart.has(candidate)) {
        matchedDelStart = candidate
        break
      }
    }
    if (matchedDelStart === undefined) continue

    usedDelStart.add(matchedDelStart)
    moved.add(matchedDelStart)
    moved.add(matchedDelStart + 1)
    moved.add(matchedDelStart + 2)
    moved.add(i)
    moved.add(i + 1)
    moved.add(i + 2)
  }

  return moved
}

export const parseDiff = (
  patch: string,
  options?: ParseDiffOptions
): ParsedDiff => {
  if (patch.length === 0) {
    return {
      rows: [],
      additions: 0,
      deletions: 0,
      movedCount: 0,
      foldedImportLines: 0,
      unplacedComments: options?.comments ?? []
    }
  }

  const trimmedPatch = patch.endsWith("\n") ? patch.slice(0, -1) : patch
  const rawLines = trimmedPatch.split(/\r?\n/)
  const hasHunks = rawLines.some((l) => l.startsWith("@@"))
  let inHunk = !hasHunks

  let entries: Array<RawEntry> = []

  for (const line of rawLines) {
    if (line.startsWith("@@")) {
      const m = HUNK_RE.exec(line)
      const oldStart = m?.[1] !== undefined ? Number(m[1]) : 1
      const newStart = m?.[2] !== undefined ? Number(m[2]) : 1
      inHunk = true
      entries.push({ kind: "hunk", text: line, oldStart, newStart })
      continue
    }

    if (hasHunks && line.startsWith("diff ")) {
      inHunk = false
      continue
    }

    if (!inHunk) {
      continue
    }

    if (line.startsWith("+")) {
      entries.push({ kind: "add", text: line.slice(1) })
    } else if (line.startsWith("-")) {
      entries.push({ kind: "del", text: line.slice(1) })
    } else if (line.startsWith("\\")) {
      entries.push({ kind: "meta", text: line })
    } else if (line.startsWith(" ")) {
      entries.push({ kind: "ctx", text: line.slice(1) })
    } else {
      entries.push({ kind: "ctx", text: line })
    }
  }

  if (options?.hideWhitespace === true) {
    entries = collapseWhitespacePairs(entries)
  }

  // Index comments by side + line number
  const oldComments = new Map<number, Array<DiffComment>>()
  const newComments = new Map<number, Array<DiffComment>>()
  for (const c of options?.comments ?? []) {
    if (c.line === undefined) continue
    const bucket = c.side === "old" ? oldComments : newComments
    let list = bucket.get(c.line)
    if (list === undefined) {
      list = []
      bucket.set(c.line, list)
    }
    list.push(c)
  }

  // Step 1: assign exact oldLine/newLine to EVERY line first
  let curOld = 1
  let curNew = 1
  let additions = 0
  let deletions = 0
  const numbered: Array<DiffLineRow> = []

  for (const entry of entries) {
    if (entry.kind === "hunk") {
      curOld = entry.oldStart ?? 1
      curNew = entry.newStart ?? 1
      numbered.push(
        DiffRow.Line({
          kind: "hunk",
          text: entry.text
        })
      )
      continue
    }

    if (entry.kind === "meta") {
      numbered.push(
        DiffRow.Line({
          kind: "meta",
          text: entry.text
        })
      )
      continue
    }

    const importFlag = isImportLine(entry.text)

    if (entry.kind === "del") {
      const oldLine = curOld
      curOld += 1
      deletions += 1
      const attached = oldComments.get(oldLine)
      numbered.push(
        DiffRow.Line({
          kind: "del",
          text: entry.text,
          oldLine,
          ...(importFlag ? { isImport: true } : {}),
          ...(attached !== undefined && attached.length > 0
            ? { comments: attached }
            : {})
        })
      )
    } else if (entry.kind === "add") {
      const newLine = curNew
      curNew += 1
      additions += 1
      const attached = newComments.get(newLine)
      numbered.push(
        DiffRow.Line({
          kind: "add",
          text: entry.text,
          newLine,
          ...(importFlag ? { isImport: true } : {}),
          ...(attached !== undefined && attached.length > 0
            ? { comments: attached }
            : {})
        })
      )
    } else {
      const oldLine = curOld
      const newLine = curNew
      curOld += 1
      curNew += 1
      const attachedOld = oldComments.get(oldLine) ?? []
      const attachedNew = newComments.get(newLine) ?? []
      const attached =
        attachedOld.length > 0 || attachedNew.length > 0
          ? [...attachedOld, ...attachedNew]
          : undefined
      numbered.push(
        DiffRow.Line({
          kind: "ctx",
          text: entry.text,
          oldLine,
          newLine,
          ...(importFlag ? { isImport: true } : {}),
          ...(attached !== undefined ? { comments: attached } : {})
        })
      )
    }
  }

  const placed = new Set(numbered.flatMap((row) => row.comments ?? []))

  // Step 2: O(N) moved-block detection
  const movedSet = detectMoves(numbered)
  const withMoves: Array<DiffLineRow> = numbered.map((row, idx) =>
    movedSet.has(idx) ? { ...row, moved: true } : row
  )

  // Step 3: fold contiguous uncommented import lines when hideImports is enabled
  let foldedImportLines = 0
  let finalRows: Array<DiffRow>

  if (options?.hideImports === true) {
    finalRows = []
    let i = 0
    while (i < withMoves.length) {
      const row = withMoves[i]
      if (row === undefined) break
      const foldable =
        row.kind !== "hunk" &&
        row.kind !== "meta" &&
        row.isImport === true &&
        (row.comments === undefined || row.comments.length === 0)
      if (!foldable) {
        finalRows.push(row)
        i += 1
        continue
      }
      let count = 0
      while (i < withMoves.length) {
        const cur = withMoves[i]
        if (
          cur !== undefined &&
          cur.kind !== "hunk" &&
          cur.kind !== "meta" &&
          cur.isImport === true &&
          (cur.comments === undefined || cur.comments.length === 0)
        ) {
          count += 1
          i += 1
        } else {
          break
        }
      }
      foldedImportLines += count
      finalRows.push(DiffRow.Folded({ count }))
    }
  } else {
    finalRows = withMoves
  }

  return {
    rows: finalRows,
    additions,
    deletions,
    movedCount: movedSet.size,
    foldedImportLines,
    unplacedComments: (options?.comments ?? []).filter((c) => !placed.has(c))
  }
}

const makeEmptyCell = (): SplitDiffCell => ({
  kind: "empty",
  text: ""
})

const toCell = (
  row: DiffLineRow,
  kind: "add" | "del" | "ctx",
  line: number | undefined
): SplitDiffCell => ({
  kind,
  text: row.text,
  ...(line !== undefined ? { line } : {}),
  ...(row.moved === true ? { moved: true } : {}),
  ...(row.comments !== undefined ? { comments: row.comments } : {})
})

export const pairSplitRows = (
  rows: ReadonlyArray<DiffRow>
): ReadonlyArray<SplitDiffRow> => {
  const out: Array<SplitDiffRow> = []
  let i = 0

  while (i < rows.length) {
    const row = rows[i]
    if (row === undefined) break

    if (isFoldedRow(row)) {
      out.push(SplitDiffRow.Folded({ count: row.count }))
      i += 1
      continue
    }

    if (row.kind === "hunk") {
      out.push(SplitDiffRow.Hunk({ text: row.text }))
      i += 1
      continue
    }

    if (row.kind === "meta") {
      out.push(SplitDiffRow.Meta({ text: row.text }))
      i += 1
      continue
    }

    if (row.kind === "ctx") {
      const oldComments = row.comments?.filter((c) => c.side === "old")
      const newComments = row.comments?.filter((c) => c.side === "new")
      const left: SplitDiffCell = {
        kind: "ctx",
        text: row.text,
        ...(row.oldLine !== undefined ? { line: row.oldLine } : {}),
        ...(oldComments !== undefined && oldComments.length > 0
          ? { comments: oldComments }
          : {})
      }
      const right: SplitDiffCell = {
        kind: "ctx",
        text: row.text,
        ...(row.newLine !== undefined ? { line: row.newLine } : {}),
        ...(newComments !== undefined && newComments.length > 0
          ? { comments: newComments }
          : {})
      }
      out.push(SplitDiffRow.Pair({ left, right }))
      i += 1
      continue
    }

    // Collect contiguous del then add block
    const dels: Array<DiffLineRow> = []
    const adds: Array<DiffLineRow> = []
    while (i < rows.length) {
      const cur = rows[i]
      if (cur !== undefined && isLineRow(cur) && cur.kind === "del") {
        dels.push(cur)
        i += 1
      } else {
        break
      }
    }
    while (i < rows.length) {
      const cur = rows[i]
      if (cur !== undefined && isLineRow(cur) && cur.kind === "add") {
        adds.push(cur)
        i += 1
      } else {
        break
      }
    }

    const pairs = Math.max(dels.length, adds.length)
    for (let k = 0; k < pairs; k += 1) {
      const d = dels[k]
      const a = adds[k]
      out.push(
        SplitDiffRow.Pair({
          left: d !== undefined ? toCell(d, "del", d.oldLine) : makeEmptyCell(),
          right: a !== undefined ? toCell(a, "add", a.newLine) : makeEmptyCell()
        })
      )
    }
  }

  return out
}
