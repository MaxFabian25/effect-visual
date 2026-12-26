export type SyntaxKind = "plain" | "kw" | "type" | "str" | "num" | "com"

export interface SyntaxToken {
  readonly kind: SyntaxKind
  readonly text: string
}

const LANG_ALIASES: Record<string, string> = {
  ts: "ts",
  typescript: "ts",
  mts: "ts",
  cts: "ts",
  tsx: "tsx",
  js: "js",
  javascript: "js",
  mjs: "js",
  cjs: "js",
  jsx: "jsx",
  py: "py",
  python: "py",
  rs: "rs",
  rust: "rs",
  go: "go",
  golang: "go",
  css: "css",
  scss: "css",
  html: "html",
  htm: "html",
  xml: "html",
  svg: "html",
  json: "json",
  jsonc: "json",
  toml: "toml",
  sql: "sql",
  sh: "sh",
  shell: "sh",
  zsh: "sh",
  bash: "bash"
}

export const normalizeLang = (raw?: string): string => {
  if (raw === undefined) return ""
  const cleaned = raw.trim().toLowerCase()
  if (cleaned.length === 0) return ""
  return Object.hasOwn(LANG_ALIASES, cleaned)
    ? (LANG_ALIASES[cleaned] ?? "")
    : ""
}

export const detectLangFromPath = (filePath: string): string => {
  const base = filePath.split("/").pop() ?? filePath
  const lower = base.toLowerCase()
  if (lower === ".bashrc" || lower === ".zshrc" || lower === ".profile") {
    return "bash"
  }
  const dot = lower.lastIndexOf(".")
  if (dot <= 0) return ""
  return normalizeLang(lower.slice(dot + 1))
}

const JS_TS_KW = new Set([
  "as",
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "from",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "keyof",
  "let",
  "new",
  "null",
  "of",
  "private",
  "protected",
  "public",
  "readonly",
  "return",
  "satisfies",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "type",
  "typeof",
  "undefined",
  "var",
  "void",
  "while",
  "yield"
])

const JS_TS_TYPES = new Set([
  "Array",
  "BigInt",
  "Boolean",
  "Date",
  "Error",
  "Map",
  "Number",
  "Object",
  "Promise",
  "Readonly",
  "ReadonlyArray",
  "ReadonlyMap",
  "ReadonlySet",
  "Record",
  "RegExp",
  "Set",
  "String",
  "Symbol",
  "any",
  "bigint",
  "boolean",
  "never",
  "number",
  "object",
  "string",
  "symbol",
  "unknown"
])

const PY_KW = new Set([
  "False",
  "None",
  "True",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield"
])

const PY_TYPES = new Set([
  "Any",
  "Callable",
  "Dict",
  "List",
  "Optional",
  "Sequence",
  "Set",
  "Tuple",
  "Union",
  "bool",
  "bytes",
  "dict",
  "float",
  "int",
  "list",
  "set",
  "str",
  "tuple"
])

const RS_KW = new Set([
  "as",
  "async",
  "await",
  "break",
  "const",
  "continue",
  "crate",
  "dyn",
  "else",
  "enum",
  "extern",
  "false",
  "fn",
  "for",
  "if",
  "impl",
  "in",
  "let",
  "loop",
  "match",
  "mod",
  "move",
  "mut",
  "pub",
  "ref",
  "return",
  "self",
  "static",
  "struct",
  "super",
  "trait",
  "true",
  "type",
  "unsafe",
  "use",
  "where",
  "while"
])

const RS_TYPES = new Set([
  "Box",
  "Option",
  "Result",
  "Self",
  "String",
  "Vec",
  "bool",
  "char",
  "f32",
  "f64",
  "i128",
  "i16",
  "i32",
  "i64",
  "i8",
  "isize",
  "str",
  "u128",
  "u16",
  "u32",
  "u64",
  "u8",
  "usize"
])

const GO_KW = new Set([
  "break",
  "case",
  "chan",
  "const",
  "continue",
  "default",
  "defer",
  "else",
  "fallthrough",
  "false",
  "for",
  "func",
  "go",
  "goto",
  "if",
  "import",
  "interface",
  "map",
  "nil",
  "package",
  "range",
  "return",
  "select",
  "struct",
  "switch",
  "true",
  "type",
  "var"
])

const GO_TYPES = new Set([
  "any",
  "bool",
  "byte",
  "comparable",
  "error",
  "float32",
  "float64",
  "int",
  "int16",
  "int32",
  "int64",
  "int8",
  "rune",
  "string",
  "uint",
  "uint16",
  "uint32",
  "uint64",
  "uint8",
  "uintptr"
])

const SQL_KW = new Set([
  "ADD",
  "ALL",
  "ALTER",
  "AND",
  "AS",
  "ASC",
  "BEGIN",
  "BETWEEN",
  "BY",
  "CASE",
  "COMMIT",
  "CREATE",
  "DELETE",
  "DESC",
  "DISTINCT",
  "DROP",
  "ELSE",
  "END",
  "EXISTS",
  "FALSE",
  "FROM",
  "GROUP",
  "HAVING",
  "IF",
  "IN",
  "INDEX",
  "INNER",
  "INSERT",
  "INTO",
  "IS",
  "JOIN",
  "KEY",
  "LEFT",
  "LIMIT",
  "NOT",
  "NULL",
  "OFFSET",
  "ON",
  "OR",
  "ORDER",
  "OUTER",
  "PRIMARY",
  "REFERENCES",
  "RIGHT",
  "ROLLBACK",
  "SELECT",
  "SET",
  "TABLE",
  "THEN",
  "TRUE",
  "UNION",
  "UNIQUE",
  "UPDATE",
  "VALUES",
  "VIEW",
  "WHEN",
  "WHERE"
])

const SQL_TYPES = new Set([
  "BIGINT",
  "BOOLEAN",
  "CHAR",
  "DATE",
  "DECIMAL",
  "FLOAT",
  "INT",
  "INTEGER",
  "JSON",
  "JSONB",
  "NUMERIC",
  "REAL",
  "SERIAL",
  "SMALLINT",
  "TEXT",
  "TIME",
  "TIMESTAMP",
  "UUID",
  "VARCHAR"
])

const SH_KW = new Set([
  "case",
  "do",
  "done",
  "elif",
  "else",
  "esac",
  "export",
  "fi",
  "for",
  "function",
  "if",
  "in",
  "local",
  "readonly",
  "return",
  "set",
  "then",
  "unset",
  "until",
  "while"
])

const CSS_KW = new Set([
  "@charset",
  "@container",
  "@font-face",
  "@import",
  "@keyframes",
  "@layer",
  "@media",
  "@supports",
  "important"
])

const JSON_KW = new Set(["true", "false", "null"])
const TOML_KW = new Set(["true", "false"])

const pushToken = (
  out: Array<SyntaxToken>,
  kind: SyntaxKind,
  text: string
): void => {
  if (text.length === 0) return
  const prev = out[out.length - 1]
  if (prev !== undefined && prev.kind === kind) {
    out[out.length - 1] = { kind, text: prev.text + text }
  } else {
    out.push({ kind, text })
  }
}

const isDigit = (ch: string): boolean => ch >= "0" && ch <= "9"

const isIdentStart = (ch: string): boolean =>
  (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_"

const isIdentChar = (ch: string): boolean => isIdentStart(ch) || isDigit(ch)

const readQuoted = (code: string, start: number, quote: string): number => {
  let i = start + 1
  while (i < code.length) {
    const ch = code[i]
    if (ch === "\\" && quote !== "`") {
      i += 2
      continue
    }
    if (ch === "\\" && quote === "`") {
      i += 2
      continue
    }
    if (ch === quote) return i + 1
    if (ch === "\n" && quote !== "`") return i
    i += 1
  }
  return i
}

const readTripleQuoted = (
  code: string,
  start: number,
  quote: string
): number => {
  const delim = quote + quote + quote
  let i = start + 3
  while (i < code.length) {
    if (code[i] === "\\") {
      i += 2
      continue
    }
    if (code.startsWith(delim, i)) return i + 3
    i += 1
  }
  return i
}

const readLineComment = (code: string, start: number): number => {
  const nl = code.indexOf("\n", start)
  return nl === -1 ? code.length : nl
}

const readBlockComment = (code: string, start: number): number => {
  const end = code.indexOf("*/", start + 2)
  return end === -1 ? code.length : end + 2
}

const readNumber = (code: string, start: number): number => {
  let i = start
  if (
    code[i] === "0" &&
    (code[i + 1] === "x" ||
      code[i + 1] === "X" ||
      code[i + 1] === "b" ||
      code[i + 1] === "B" ||
      code[i + 1] === "o" ||
      code[i + 1] === "O")
  ) {
    i += 2
    while (i < code.length && /[0-9a-fA-F_]/.test(code[i] ?? "")) i += 1
    return i
  }
  while (i < code.length && (isDigit(code[i] ?? "") || code[i] === "_")) {
    i += 1
  }
  if (code[i] === "." && isDigit(code[i + 1] ?? "")) {
    i += 1
    while (i < code.length && (isDigit(code[i] ?? "") || code[i] === "_")) {
      i += 1
    }
  }
  if (code[i] === "e" || code[i] === "E") {
    let j = i + 1
    if (code[j] === "+" || code[j] === "-") j += 1
    if (isDigit(code[j] ?? "")) {
      i = j
      while (i < code.length && (isDigit(code[i] ?? "") || code[i] === "_")) {
        i += 1
      }
    }
  }
  return i
}

/** A `>` inside a quoted attribute doesn't end the tag, unless the quote is never closed. */
const tagEnd = (code: string, start: number): number => {
  const tag = /<(?:"[^"]*"|'[^']*'|[^'">])*>/y
  tag.lastIndex = start
  return tag.test(code) ? tag.lastIndex - 1 : code.indexOf(">", start + 1)
}

const tokenizeHtml = (code: string): ReadonlyArray<SyntaxToken> => {
  const out: Array<SyntaxToken> = []
  let i = 0
  while (i < code.length) {
    if (code.startsWith("<!--", i)) {
      const end = code.indexOf("-->", i + 4)
      const next = end === -1 ? code.length : end + 3
      pushToken(out, "com", code.slice(i, next))
      i = next
      continue
    }
    if (code[i] === "<") {
      const close = tagEnd(code, i)
      if (close === -1) {
        pushToken(out, "plain", code.slice(i))
        break
      }
      const tagBody = code.slice(i, close + 1)
      let j = 0
      // Opening `<` or `</` or `<!`
      if (tagBody.startsWith("</") || tagBody.startsWith("<!")) {
        pushToken(out, "plain", tagBody.slice(0, 2))
        j = 2
      } else {
        pushToken(out, "plain", "<")
        j = 1
      }
      // Tag name
      const nameStart = j
      while (j < tagBody.length && /[A-Za-z0-9:_-]/.test(tagBody[j] ?? "")) {
        j += 1
      }
      if (j > nameStart) {
        pushToken(out, "kw", tagBody.slice(nameStart, j))
      }
      // Attributes inside tag
      while (j < tagBody.length) {
        const ch = tagBody[j] ?? ""
        if (ch === '"' || ch === "'") {
          const end = readQuoted(tagBody, j, ch)
          pushToken(out, "str", tagBody.slice(j, end))
          j = end
        } else if (isIdentStart(ch)) {
          const s = j
          while (
            j < tagBody.length &&
            /[A-Za-z0-9:_-]/.test(tagBody[j] ?? "")
          ) {
            j += 1
          }
          pushToken(out, "type", tagBody.slice(s, j))
        } else {
          pushToken(out, "plain", ch)
          j += 1
        }
      }
      i = close + 1
      continue
    }
    const nextLt = code.indexOf("<", i)
    const end = nextLt === -1 ? code.length : nextLt
    pushToken(out, "plain", code.slice(i, end))
    i = end
  }
  return out
}

export const tokenizeCode = (
  code: string,
  lang?: string
): ReadonlyArray<SyntaxToken> => {
  if (code.length === 0) return []
  const norm = normalizeLang(lang)
  if (norm.length === 0) {
    return [{ kind: "plain", text: code }]
  }
  if (norm === "html") {
    return tokenizeHtml(code)
  }

  const out: Array<SyntaxToken> = []
  let i = 0
  const len = code.length

  const isJsLike =
    norm === "ts" || norm === "tsx" || norm === "js" || norm === "jsx"
  const hasSlashComment =
    isJsLike || norm === "rs" || norm === "go" || norm === "css"
  const hasHashComment =
    norm === "py" || norm === "sh" || norm === "bash" || norm === "toml"
  const hasDashComment = norm === "sql"

  const kwSet = isJsLike
    ? JS_TS_KW
    : norm === "py"
      ? PY_KW
      : norm === "rs"
        ? RS_KW
        : norm === "go"
          ? GO_KW
          : norm === "sql"
            ? SQL_KW
            : norm === "sh" || norm === "bash"
              ? SH_KW
              : norm === "css"
                ? CSS_KW
                : norm === "json"
                  ? JSON_KW
                  : TOML_KW

  const typeSet = isJsLike
    ? JS_TS_TYPES
    : norm === "py"
      ? PY_TYPES
      : norm === "rs"
        ? RS_TYPES
        : norm === "go"
          ? GO_TYPES
          : norm === "sql"
            ? SQL_TYPES
            : null

  while (i < len) {
    const ch = code[i] ?? ""
    const next = code[i + 1] ?? ""
    const prev = code[i - 1] ?? " "

    // Comments. SCSS counts as CSS here, where `//` also stands in an address.
    if (
      hasSlashComment &&
      ch === "/" &&
      next === "/" &&
      (norm !== "css" || /\s/u.test(prev))
    ) {
      const end = readLineComment(code, i)
      pushToken(out, "com", code.slice(i, end))
      i = end
      continue
    }
    if ((hasSlashComment || norm === "sql") && ch === "/" && next === "*") {
      const end = readBlockComment(code, i)
      pushToken(out, "com", code.slice(i, end))
      i = end
      continue
    }
    // In a shell, `$#`, `${#name}` and `a#b` hold no comment.
    if (
      hasHashComment &&
      ch === "#" &&
      ((norm !== "sh" && norm !== "bash") || /[\s;|&()]/u.test(prev))
    ) {
      const end = readLineComment(code, i)
      pushToken(out, "com", code.slice(i, end))
      i = end
      continue
    }
    if (hasDashComment && ch === "-" && next === "-") {
      const end = readLineComment(code, i)
      pushToken(out, "com", code.slice(i, end))
      i = end
      continue
    }

    // Strings
    if (
      norm === "py" &&
      (ch === '"' || ch === "'") &&
      code[i + 1] === ch &&
      code[i + 2] === ch
    ) {
      const end = readTripleQuoted(code, i, ch)
      pushToken(out, "str", code.slice(i, end))
      i = end
      continue
    }
    // In Rust, a single quote is a character such as 'a' or '\n', or starts a lifetime.
    const isLifetime =
      norm === "rs" &&
      ch === "'" &&
      !/^'(?:\\.[^']*|[^\\'])'/u.test(code.slice(i, i + 12))
    if (
      ch === '"' ||
      (ch === "'" && norm !== "json" && !isLifetime) ||
      (ch === "`" &&
        (isJsLike || norm === "go" || norm === "sh" || norm === "bash"))
    ) {
      const end = readQuoted(code, i, ch)
      pushToken(out, "str", code.slice(i, end))
      i = end
      continue
    }

    // Numbers
    if (isDigit(ch)) {
      const end = readNumber(code, i)
      pushToken(out, "num", code.slice(i, end))
      i = end
      continue
    }

    // CSS @rules
    if (norm === "css" && ch === "@" && isIdentStart(next)) {
      let j = i + 1
      while (j < len && /[a-zA-Z0-9_-]/.test(code[j] ?? "")) j += 1
      const word = code.slice(i, j)
      pushToken(out, kwSet.has(word) ? "kw" : "plain", word)
      i = j
      continue
    }

    // Identifiers / keywords / types
    if (isIdentStart(ch)) {
      let j = i + 1
      while (j < len && isIdentChar(code[j] ?? "")) j += 1
      const word = code.slice(i, j)
      if (norm === "sql") {
        const upper = word.toUpperCase()
        if (kwSet.has(upper)) {
          pushToken(out, "kw", word)
        } else if (typeSet !== null && typeSet.has(upper)) {
          pushToken(out, "type", word)
        } else {
          pushToken(out, "plain", word)
        }
      } else if (kwSet.has(word)) {
        pushToken(out, "kw", word)
      } else if (
        typeSet !== null &&
        (typeSet.has(word) ||
          ((isJsLike || norm === "rs" || norm === "go") &&
            word[0] !== undefined &&
            word[0] >= "A" &&
            word[0] <= "Z" &&
            /[a-z]/.test(word)))
      ) {
        pushToken(out, "type", word)
      } else {
        pushToken(out, "plain", word)
      }
      i = j
      continue
    }

    pushToken(out, "plain", ch)
    i += 1
  }

  return out
}
