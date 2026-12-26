import { describe, expect, test } from "bun:test"
import { evalExpr, withoutNoise } from "../src/core/expr.js"

describe("evalExpr", () => {
  test("invalid intermediate calculations cannot qualify as a success", () => {
    for (const expr of [
      "150/0",
      "150/0 >= 2",
      "min(150/0, 3)",
      "1e300 * 1e300 > 1",
      "pow(0,-1) ? 1 : 0"
    ]) {
      expect(evalExpr(expr)).toBeNaN()
    }
    expect(evalExpr("spend ? 150 / spend : 0", { spend: 0 })).toBe(0)
  })

  test("logical guards ignore only an unneeded result and still require valid syntax", () => {
    const trial = (expr: string) =>
      [0, 50, 100].map((spend) => evalExpr(expr, { spend }))
    expect(trial("spend > 0 && 150 / spend >= 2")).toEqual([0, 1, 0])
    expect(trial("spend == 0 || 150 / spend >= 2")).toEqual([1, 1, 0])
    expect(evalExpr("0 && 1/0 && 2 || 4")).toBe(1)
    expect(evalExpr("-2 || 1/0 || 0")).toBe(1)
    for (const expr of [
      "1 && 1/0",
      "0 || 1/0",
      "1/0 && 0",
      "1/0 || 1",
      "1 || (2 + )",
      "0 &&"
    ]) {
      expect(evalExpr(expr)).toBeNaN()
    }
  })

  test("evaluates arithmetic, precedence, power, and unary operators", () => {
    expect(evalExpr(42, {})).toBe(42)
    expect(evalExpr("2 + 3 * 4", {})).toBe(14)
    expect(evalExpr("(2 + 3) * 4", {})).toBe(20)
    expect(evalExpr("2 ^ 3 ^ 2", {})).toBe(512)
    expect(evalExpr("2 ^ -3", {})).toBe(0.125)
    expect(evalExpr("-2 ^ 2", {})).toBe(-4)
    expect(evalExpr("1.5e2 + 50", {})).toBe(200)
    expect(evalExpr("10 % 3", {})).toBe(1)
    expect(evalExpr("!0", {})).toBe(1)
    expect(evalExpr("!5", {})).toBe(0)
  })

  test("a shown result has no floating-point noise, and an exact number stays exact", () => {
    const shown = (expr: string) => withoutNoise(evalExpr(expr))
    expect(shown("3 * 1.1")).toBe(3.3)
    expect(shown("0.07 * 100")).toBe(7)
    expect(shown("0.1 + 0.2 - 0.3")).toBe(0)
    expect(shown("1.001 - 1")).toBe(0.001)
    expect(shown("2 ^ 53 - 1")).toBe(9007199254740991)
    expect(shown("9007199254740991 - 9007199254740990")).toBe(1)
    expect(shown("150 / 0")).toBeNaN()
  })

  test("noise decides no comparison, and a further formula gets the exact result", () => {
    expect(evalExpr("3 * 1.1 <= 3.3 && 0.1 + 0.2 == 0.3")).toBe(1)
    expect(evalExpr("3 * 1.1 > 3.3 || 0.1 + 0.2 != 0.3")).toBe(0)
    expect(evalExpr("0.30000001 > 0.3")).toBe(1)
    expect(evalExpr("floor(third * 3)", { third: evalExpr("1 / 3") })).toBe(1)
  })

  test("evaluates variables, booleans, comparisons, logical ops, and ternary", () => {
    const vars = {
      x: 10,
      y: 20,
      enabled: true,
      disabled: false,
      ratio: "0.5"
    }
    expect(evalExpr("enabled ? x * ratio : y", vars)).toBe(5)
    expect(evalExpr("disabled ? x : y", vars)).toBe(20)
    expect(evalExpr("x < y && enabled", vars)).toBe(1)
    expect(evalExpr("x > y || disabled", vars)).toBe(0)
    expect(evalExpr("x == 10 && y != 10", vars)).toBe(1)
    expect(evalExpr("x <= 10 && y >= 20", vars)).toBe(1)
  })

  test("evaluates supported math functions", () => {
    expect(evalExpr("min(3, 1, 2)", {})).toBe(1)
    expect(evalExpr("max(3, 1, 2)", {})).toBe(3)
    expect(evalExpr("round(2.6)", {})).toBe(3)
    expect(evalExpr("floor(2.9)", {})).toBe(2)
    expect(evalExpr("ceil(2.1)", {})).toBe(3)
    expect(evalExpr("abs(-7)", {})).toBe(7)
    expect(evalExpr("pow(2, 8)", {})).toBe(256)
    expect(evalExpr("sqrt(81)", {})).toBe(9)
    expect(evalExpr("log10(1000)", {})).toBe(3)
    expect(evalExpr("clamp(15, 0, 10)", {})).toBe(10)
    expect(evalExpr("clamp(-5, 0, 10)", {})).toBe(0)
    expect(evalExpr("round(log(exp(4)))", {})).toBe(4)
  })

  test("rejects code injection, prototype properties, and malformed syntax with NaN", () => {
    expect(Number.isNaN(evalExpr("process.exit(1)", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("constructor(1)", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("toString(1)", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("__proto__", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("constructor", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("toString", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("unknownFn(1)", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("1 + * 2", {}))).toBe(true)
    expect(Number.isNaN(evalExpr("", {}))).toBe(true)
    const deep = `${"(".repeat(200)}1${")".repeat(200)}`
    expect(Number.isNaN(evalExpr(deep, {}))).toBe(true)
    const deepUnary = `${"-".repeat(200)}1`
    expect(Number.isNaN(evalExpr(deepUnary, {}))).toBe(true)
  })
})
