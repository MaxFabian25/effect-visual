import type { ChangeSource, Explanation } from "../schema/explanation.js"

/* ---------- DEPTH ---------- */

export const LIMITS_HEADING = "Limits"

export interface Allowance {
  readonly sections: number
  readonly words: number
}

/**
 * How much page a change may take, by its lines of code. An approved page of about 530 words and 3 sections for 229
 * lines set the middle row, and the other two are estimates from it.
 */
const ALLOWANCES: ReadonlyArray<Allowance & { readonly upTo: number }> = [
  { upTo: 60, sections: 2, words: 320 },
  { upTo: 600, sections: 4, words: 650 },
  { upTo: Number.POSITIVE_INFINITY, sections: 6, words: 1000 }
]

/** Tests and mechanical files don't count, because a page explains neither. */
export const pageAllowance = (linesOfCode: number): Allowance => {
  const { sections, words } = ALLOWANCES.find(
    ({ upTo }) => linesOfCode <= upTo
  ) ?? { sections: 0, words: 0 }
  return { sections, words }
}

const counted = (count: number, noun: string) =>
  `${formatNumber(count)} ${noun}${count === 1 ? "" : "s"}`

/** Says how much of its allowance a page uses. */
export const describeLength = (
  linesOfCode: number,
  used: Allowance
): string => {
  const { sections, words } = pageAllowance(linesOfCode)
  return `${formatNumber(used.sections)} of ${counted(sections, "section")} and ${formatNumber(used.words)} of ${counted(words, "word")}`
}

export const describeAllowance = (linesOfCode: number): string => {
  const { sections, words } = pageAllowance(linesOfCode)
  return `${counted(linesOfCode, "line")} of code changed, so the page may have up to ${counted(sections, "section")} and ${counted(words, "word")}`
}

/** The whole table, for authors. */
export const describeAllowances = (): string =>
  ALLOWANCES.map(
    ({ upTo, sections, words }) =>
      `${Number.isFinite(upTo) ? `Up to ${counted(upTo, "line")}` : "More lines"}: ${counted(sections, "section")} and ${counted(words, "word")}.`
  ).join(" ")

const wordsIn = (text: string): number =>
  text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

/** Counts what a reader sees in rendered HTML, so the labels that the page works out count too. */
export const countWords = (html: string): number =>
  wordsIn(html.replace(/<[^>]*>/gu, " ").replace(/&#?\w+;/gu, "'"))

/**
 * Known limits and evidence are free, because a page must never lose one to become shorter. This counts their words as
 * `countWords` finds them on the page, where code stands in an element of its own.
 */
export const countFreeWords = ({
  evidence,
  limits
}: Pick<Explanation, "evidence" | "limits">): number =>
  [
    LIMITS_HEADING,
    ...limits.flatMap(({ claim, text }) => [claim, text]),
    evidence ?? ""
  ].reduce(
    (sum, text) =>
      sum +
      wordsIn(
        textParts(text)
          .map((part) => part.text)
          .join(" ")
      ),
    0
  )

/** Says what is too long, or nothing when the page keeps to its allowance. */
export const overAllowance = (
  linesOfCode: number,
  used: Allowance
): string | undefined => {
  const allowed = pageAllowance(linesOfCode)
  return used.sections <= allowed.sections && used.words <= allowed.words
    ? undefined
    : `The page is too long for the change. ${describeAllowance(linesOfCode)}. It has ${counted(used.sections, "section")} and ${counted(used.words, "word")}, with the words in figures counted, and without those of the limits and the evidence. Explain fewer things, and never cut a risk, a known limit or a failed check.`
}

/* ---------- TEXT ---------- */

export interface TextPart {
  readonly text: string
  readonly code: boolean
}

/** Splits text at its backticks. What stands between two of them is code or a measured value. */
export const textParts = (text: string): ReadonlyArray<TextPart> =>
  text
    .split(/(`[^`]+`)/u)
    .filter((part) => part !== "")
    .map((part) =>
      /^`[^`]+`$/u.test(part)
        ? { text: part.slice(1, -1), code: true }
        : { text: part, code: false }
    )

export const plainText = (text: string): string =>
  textParts(text)
    .map((part) => part.text)
    .join("")

/** A blank line starts a new paragraph. */
export const paragraphs = (text: string): ReadonlyArray<string> =>
  text.split(/\n\s*\n/u).filter((part) => part.trim() !== "")

const numbers = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 17 })

export const formatNumber = (value: number): string => numbers.format(value)

export const formatAmount = (value: number, unit: string): string =>
  /^[%°]$/u.test(unit)
    ? `${formatNumber(value)}${unit}`
    : `${formatNumber(value)} ${unit}`

/* ---------- SOURCE ---------- */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
]

export const formatDay = (day: string): string => {
  const [year = "", month = "", date = ""] = day.split("-")
  return `${String(Number(date))} ${MONTHS[Number(month) - 1] ?? month} ${year}`
}

const PULL_REQUEST_STATES = {
  open: "open since",
  merged: "merged on",
  closed: "closed without a merge on"
} as const

export interface SourceSentence {
  readonly name: string
  readonly url?: string
  readonly rest: string
}

export const sourceSentence = (source: ChangeSource): SourceSentence =>
  "number" in source
    ? {
        name: `Pull request ${String(source.number)}`,
        url: source.url,
        rest: ` in ${source.repo}, ${PULL_REQUEST_STATES[source.state]} ${formatDay(source.date)}.`
      }
    : {
        name: `Branch ${source.branch}`,
        rest: `, compared with ${source.base}, last changed on ${formatDay(source.date)}.`
      }
