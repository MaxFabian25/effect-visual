type Token =
  | { readonly kind: "num"; readonly value: number }
  | { readonly kind: "ident"; readonly value: string }
  | { readonly kind: "op"; readonly value: string }
  | { readonly kind: "punct"; readonly value: string }

type MathFn = (args: ReadonlyArray<number>) => number

const finite = (value: number) => (Number.isFinite(value) ? value : Number.NaN)
/**
 * Arithmetic with fractions leaves noise after the 15th digit, as in 3 * 1.1.
 * In a sum, that digit is counted in the largest part, as in 1.001 - 1.
 */
const withoutNoise = (value: number, largest = Math.abs(value)) => {
  const decimals = 14 - Math.floor(Math.log10(largest))
  return Number.isInteger(value) || decimals > 100
    ? value
    : Number(value.toFixed(Math.max(0, decimals)))
}
const add = (left: number, right: number) =>
  withoutNoise(left + right, Math.max(Math.abs(left), Math.abs(right)))
const truthValue = (value: number) =>
  Number.isNaN(value) ? Number.NaN : Number(value !== 0)

const FUNCS: Record<string, MathFn> = {
  min: (args) => (args.length >= 1 ? Math.min(...args) : Number.NaN),
  max: (args) => (args.length >= 1 ? Math.max(...args) : Number.NaN),
  round: (args) =>
    args.length === 1 ? Math.round(args[0] ?? Number.NaN) : Number.NaN,
  floor: (args) =>
    args.length === 1 ? Math.floor(args[0] ?? Number.NaN) : Number.NaN,
  ceil: (args) =>
    args.length === 1 ? Math.ceil(args[0] ?? Number.NaN) : Number.NaN,
  abs: (args) =>
    args.length === 1 ? Math.abs(args[0] ?? Number.NaN) : Number.NaN,
  pow: (args) =>
    args.length === 2
      ? Math.pow(args[0] ?? Number.NaN, args[1] ?? Number.NaN)
      : Number.NaN,
  sqrt: (args) =>
    args.length === 1 ? Math.sqrt(args[0] ?? Number.NaN) : Number.NaN,
  log: (args) =>
    args.length === 1 ? Math.log(args[0] ?? Number.NaN) : Number.NaN,
  log10: (args) =>
    args.length === 1 ? Math.log10(args[0] ?? Number.NaN) : Number.NaN,
  exp: (args) =>
    args.length === 1 ? Math.exp(args[0] ?? Number.NaN) : Number.NaN,
  clamp: (args) => {
    if (args.length !== 3) return Number.NaN
    const v = args[0] ?? Number.NaN
    const lo = args[1] ?? Number.NaN
    const hi = args[2] ?? Number.NaN
    if (Number.isNaN(v) || Number.isNaN(lo) || Number.isNaN(hi)) {
      return Number.NaN
    }
    return Math.min(Math.max(v, lo), hi)
  }
}

const TWO_CHAR_OPS = new Set(["<=", ">=", "==", "!=", "&&", "||"])
const ONE_CHAR_OPS = new Set(["+", "-", "*", "/", "%", "^", "!", "<", ">"])
const PUNCT = new Set(["(", ")", ",", "?", ":"])

const isDigit = (ch: string): boolean => ch >= "0" && ch <= "9"

const isIdentStart = (ch: string): boolean =>
  (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_"

const isIdentContinue = (ch: string): boolean => isIdentStart(ch) || isDigit(ch)

const tokenize = (input: string): ReadonlyArray<Token> | null => {
  const tokens: Array<Token> = []
  let i = 0
  const len = input.length

  while (i < len) {
    const ch = input[i] ?? ""
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1
      continue
    }

    const next = input[i + 1] ?? ""

    if (isDigit(ch) || (ch === "." && isDigit(next))) {
      const start = i
      let seenDot = false
      while (i < len) {
        const c = input[i] ?? ""
        if (isDigit(c)) {
          i += 1
        } else if (c === "." && !seenDot) {
          seenDot = true
          i += 1
        } else {
          break
        }
      }
      if (i < len && (input[i] === "e" || input[i] === "E")) {
        i += 1
        if (i < len && (input[i] === "+" || input[i] === "-")) {
          i += 1
        }
        const expStart = i
        while (i < len && isDigit(input[i] ?? "")) {
          i += 1
        }
        if (i === expStart) return null
      }
      // Reject trailing dot or identifier immediately glued to number
      if (i < len && (input[i] === "." || isIdentStart(input[i] ?? ""))) {
        return null
      }
      const value = Number(input.slice(start, i))
      if (Number.isNaN(value)) return null
      tokens.push({ kind: "num", value })
      continue
    }

    if (isIdentStart(ch)) {
      const start = i
      i += 1
      while (i < len && isIdentContinue(input[i] ?? "")) {
        i += 1
      }
      tokens.push({ kind: "ident", value: input.slice(start, i) })
      continue
    }

    const two = input.slice(i, i + 2)
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ kind: "op", value: two })
      i += 2
      continue
    }

    if (ONE_CHAR_OPS.has(ch)) {
      tokens.push({ kind: "op", value: ch })
      i += 1
      continue
    }

    if (PUNCT.has(ch)) {
      tokens.push({ kind: "punct", value: ch })
      i += 1
      continue
    }

    return null
  }

  return tokens
}

const resolveVar = (
  name: string,
  vars: Readonly<Record<string, number | boolean | string>>
): number => {
  if (!Object.hasOwn(vars, name)) return Number.NaN
  const raw = vars[name]
  if (typeof raw === "number") return raw
  if (typeof raw === "boolean") return raw ? 1 : 0
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    if (trimmed.length === 0) return Number.NaN
    return Number(trimmed)
  }
  return Number.NaN
}

const MAX_PARSE_DEPTH = 64

class ExprParser {
  private pos = 0
  private depth = 0
  private failed = false
  private readonly tokens: ReadonlyArray<Token>
  private readonly vars: Readonly<Record<string, number | boolean | string>>

  constructor(
    tokens: ReadonlyArray<Token>,
    vars: Readonly<Record<string, number | boolean | string>>
  ) {
    this.tokens = tokens
    this.vars = vars
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private consume(): Token | undefined {
    const tok = this.tokens[this.pos]
    if (tok !== undefined) this.pos += 1
    return tok
  }

  private matchOp(op: string): boolean {
    const tok = this.peek()
    if (tok !== undefined && tok.kind === "op" && tok.value === op) {
      this.pos += 1
      return true
    }
    return false
  }

  private matchPunct(p: string): boolean {
    const tok = this.peek()
    if (tok !== undefined && tok.kind === "punct" && tok.value === p) {
      this.pos += 1
      return true
    }
    return false
  }

  private fail(): number {
    this.failed = true
    return Number.NaN
  }

  parse(): number {
    if (this.tokens.length === 0) return Number.NaN
    const result = this.parseTernary()
    if (this.failed || this.pos !== this.tokens.length) return Number.NaN
    return result
  }

  private parseTernary(): number {
    this.depth += 1
    if (this.depth > MAX_PARSE_DEPTH) {
      this.depth -= 1
      return this.fail()
    }
    try {
      const cond = this.parseOr()
      if (this.matchPunct("?")) {
        const whenTrue = this.parseTernary()
        if (!this.matchPunct(":")) return this.fail()
        const whenFalse = this.parseTernary()
        if (Number.isNaN(cond)) return Number.NaN
        return cond !== 0 ? whenTrue : whenFalse
      }
      return cond
    } finally {
      this.depth -= 1
    }
  }

  private parseOr(): number {
    let left = this.parseAnd()
    while (this.matchOp("||")) {
      const right = this.parseAnd()
      if (Number.isNaN(left)) continue
      left = left !== 0 ? 1 : truthValue(right)
    }
    return left
  }

  private parseAnd(): number {
    let left = this.parseEquality()
    while (this.matchOp("&&")) {
      const right = this.parseEquality()
      if (Number.isNaN(left)) continue
      left = left === 0 ? 0 : truthValue(right)
    }
    return left
  }

  private parseEquality(): number {
    let left = this.parseComparison()
    while (true) {
      if (this.matchOp("==")) {
        const right = this.parseComparison()
        left =
          Number.isNaN(left) || Number.isNaN(right)
            ? Number.NaN
            : left === right
              ? 1
              : 0
      } else if (this.matchOp("!=")) {
        const right = this.parseComparison()
        left =
          Number.isNaN(left) || Number.isNaN(right)
            ? Number.NaN
            : left !== right
              ? 1
              : 0
      } else {
        break
      }
    }
    return left
  }

  private parseComparison(): number {
    let left = this.parseAdditive()
    while (true) {
      if (this.matchOp("<")) {
        const right = this.parseAdditive()
        left =
          Number.isNaN(left) || Number.isNaN(right)
            ? Number.NaN
            : left < right
              ? 1
              : 0
      } else if (this.matchOp("<=")) {
        const right = this.parseAdditive()
        left =
          Number.isNaN(left) || Number.isNaN(right)
            ? Number.NaN
            : left <= right
              ? 1
              : 0
      } else if (this.matchOp(">")) {
        const right = this.parseAdditive()
        left =
          Number.isNaN(left) || Number.isNaN(right)
            ? Number.NaN
            : left > right
              ? 1
              : 0
      } else if (this.matchOp(">=")) {
        const right = this.parseAdditive()
        left =
          Number.isNaN(left) || Number.isNaN(right)
            ? Number.NaN
            : left >= right
              ? 1
              : 0
      } else {
        break
      }
    }
    return left
  }

  private parseAdditive(): number {
    let left = this.parseMultiplicative()
    while (true) {
      if (this.matchOp("+")) {
        left = add(left, this.parseMultiplicative())
      } else if (this.matchOp("-")) {
        left = add(left, -this.parseMultiplicative())
      } else {
        break
      }
    }
    return finite(left)
  }

  private parseMultiplicative(): number {
    let left = this.parseUnary()
    while (true) {
      if (this.matchOp("*")) {
        left *= this.parseUnary()
      } else if (this.matchOp("/")) {
        left /= this.parseUnary()
      } else if (this.matchOp("%")) {
        left %= this.parseUnary()
      } else {
        break
      }
    }
    return finite(left)
  }

  private parseUnary(): number {
    this.depth += 1
    if (this.depth > MAX_PARSE_DEPTH) {
      this.depth -= 1
      return this.fail()
    }
    try {
      if (this.matchOp("+")) {
        return +this.parseUnary()
      }
      if (this.matchOp("-")) {
        return -this.parseUnary()
      }
      if (this.matchOp("!")) {
        const val = this.parseUnary()
        return Number.isNaN(val) ? Number.NaN : val === 0 ? 1 : 0
      }
      return finite(this.parsePower())
    } finally {
      this.depth -= 1
    }
  }

  private parsePower(): number {
    const base = this.parsePrimary()
    if (this.matchOp("^")) {
      const exp = this.parseUnary()
      return Math.pow(base, exp)
    }
    return base
  }

  private parsePrimary(): number {
    const tok = this.peek()
    if (tok === undefined) return this.fail()

    if (tok.kind === "num") {
      this.consume()
      return tok.value
    }

    if (tok.kind === "ident") {
      this.consume()
      if (this.matchPunct("(")) {
        const args: Array<number> = []
        if (!this.matchPunct(")")) {
          while (true) {
            args.push(this.parseTernary())
            if (this.matchPunct(",")) continue
            if (this.matchPunct(")")) break
            return this.fail()
          }
        }
        if (!Object.hasOwn(FUNCS, tok.value)) return Number.NaN
        const fn = FUNCS[tok.value]
        if (fn === undefined) return Number.NaN
        if (args.some((a) => Number.isNaN(a))) return Number.NaN
        return fn(args)
      }
      return resolveVar(tok.value, this.vars)
    }

    if (this.matchPunct("(")) {
      const value = this.parseTernary()
      if (!this.matchPunct(")")) return this.fail()
      return value
    }

    return this.fail()
  }
}

export const evalExpr = (
  expr: string | number,
  vars: Readonly<Record<string, number | boolean | string>> = {}
): number => {
  if (typeof expr === "number") return finite(expr)
  if (typeof expr !== "string") return Number.NaN
  const tokens = tokenize(expr)
  if (tokens === null) return Number.NaN
  const parser = new ExprParser(tokens, vars)
  return withoutNoise(parser.parse())
}
