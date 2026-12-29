import { textParts } from "./explanation.js"

/** How far each character moves the next one, in thousandths of the type size, in Geist at its normal weight. */
const PRINTABLE = [
  250, 213, 346, 478, 629, 802, 620, 178, 274, 274, 430, 558, 201, 419, 201,
  480, 663, 384, 619, 613, 615, 626, 593, 524, 604, 593, 297, 297, 544, 540,
  544, 559, 906, 668, 680, 703, 694, 603, 590, 700, 713, 270, 597, 640, 580,
  877, 743, 739, 650, 733, 672, 640, 552, 689, 667, 945, 606, 576, 544, 347,
  455, 347, 426, 557, 248, 551, 595, 546, 595, 561, 395, 594, 581, 244, 260,
  590, 267, 877, 581, 573, 595, 595, 379, 520, 392, 575, 536, 819, 585, 537,
  537, 389, 264, 389, 523
]
const OTHERS: Readonly<Record<string, number>> = {
  "\u00a0": 250,
  "–": 591,
  "—": 907,
  "‘": 203,
  "’": 203,
  "“": 368,
  "”": 368,
  "„": 366,
  "•": 312,
  "…": 571,
  "™": 894,
  "−": 520,
  "×": 502,
  "÷": 540,
  "·": 201,
  "€": 727,
  "£": 611,
  "§": 549,
  "°": 404,
  æ: 919,
  Æ: 972,
  œ: 958,
  Œ: 1088,
  ø: 573,
  Ø: 739,
  ß: 587,
  ı: 244,
  þ: 595,
  Þ: 620,
  ð: 573,
  Ð: 694
}

/** Another font draws what Geist lacks, and an emoji is about this wide. */
const FOREIGN = 1300

/** Every character of Geist Mono. */
const MONO = 600

const FIRST_PRINTABLE = 32

const characters = new Intl.Segmenter("en", { granularity: "grapheme" })

/** An accent sits on its letter, so the letter alone gives the width. */
const advance = (character: string): number => {
  const code = character.normalize("NFD").codePointAt(0) ?? 0
  return (
    PRINTABLE[code - FIRST_PRINTABLE] ??
    OTHERS[String.fromCodePoint(code)] ??
    FOREIGN
  )
}

const sum = (text: string, width: (character: string) => number) =>
  Array.from(characters.segment(text)).reduce(
    (total, { segment }) => total + width(segment),
    0
  )

/** Figures are set in these sizes on a phone and on a page. */
export type Size = "phone" | "page"
const TEXT_SIZE = { phone: 14, page: 15 }
const CODE_SIZE = { phone: 13, page: 14 }

/** The width of code or a measured value, in pixels. */
export const codeWidth = (text: string, size: Size = "phone"): number =>
  (sum(text, (character) => (advance(character) === FOREIGN ? FOREIGN : MONO)) *
    CODE_SIZE[size]) /
  1000

/** The type size of the words and numbers inside a chart. */
const CHART_SIZE = 12

/** The width of a label inside a chart, in pixels. Its digits are all as wide as a zero at most. */
export const chartLabelWidth = (text: string): number =>
  (sum(text.replace(/\d/g, "0"), advance) * CHART_SIZE) / 1000

/** The width of one line of text in a figure, with its backticked parts in Geist Mono, in pixels. */
export const textWidth = (text: string, size: Size = "phone"): number =>
  textParts(text).reduce(
    (width, part) =>
      width +
      (part.code
        ? codeWidth(part.text, size)
        : (sum(part.text, advance) * TEXT_SIZE[size]) / 1000),
    0
  )
