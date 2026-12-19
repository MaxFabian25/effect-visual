import type { TimeoutSchema } from "../models/timeout.js"
import type { PlaygroundBlock } from "../schema/index.js"

export const checkRetry = (
  { initial, add }: typeof TimeoutSchema.Type,
  trial: PlaygroundBlock | undefined,
  policy: number,
  selected: number,
  visiblePaint: (color: string) => boolean
) => {
  const control = trial?.controls[0]
  const chart = trial?.chart
  if (!trial || control?._tag !== "Select" || !chart)
    return ["Missing retry trial"]
  const choice = control.options[policy]?.label ?? "unknown"
  const issues: string[] = []
  const report = (error: string) => {
    issues.push(`Retry "${choice}": incorrect ${error}`)
  }
  const panel = document.querySelector(".ev-trial-head")?.closest(".ev-panel")
  if (!panel) return ["Missing retry panel"]
  const buttons = panel.querySelectorAll(".ev-choices [role=radio]")
  if (
    buttons.length !== control.options.length ||
    control.options.some(
      ({ label }, i) =>
        buttons[i]?.textContent !== label ||
        buttons[i]?.getAttribute("aria-checked") !== String(i === policy)
    )
  )
    report("policy")
  const goal = initial + add
  const format = (n: number) => n.toLocaleString("en-US")
  const goalText = format(goal)
  const headers = chart.series.map((s) => s.name)
  const readings = chart.categories.map((name, i) => {
    const saved = i === 0 ? initial : goal
    const after = policy === 1 ? goal : saved + add
    const counts = [saved, after]
    const values = counts.map(format)
    const changes = counts.map((n) =>
      n === goal
        ? "matches"
        : `${format(Math.abs(n - goal))} ${n > goal ? "above" : "below"}`
    )
    const describe = (parts: string[]) =>
      parts.map((value, j) => `${headers[j]} ${value}`).join(" · ")
    return {
      name,
      counts,
      cells: [name, ...values],
      result: [trial.outputs[i]?.label ?? "", format(after)],
      description: `${name}: ${describe(values)}`,
      comparison: `${name} vs ${goalText}: ${describe(changes)}`
    }
  })

  const checkText = (part: string, selector: string, expected: string[]) => {
    const elements = panel.querySelectorAll(selector)
    if (
      elements.length !== expected.length ||
      expected.some(
        (value, i) =>
          elements[i]?.textContent !== value ||
          elements[i]?.closest('[aria-hidden="true"]')
      )
    )
      report(part)
  }
  checkText("heading", ".ev-title, .ev-field-label", [
    trial.title,
    control.label
  ])
  checkText(
    "result",
    ".ev-result dt, .ev-result dd",
    readings.flatMap((r) => r.result)
  )
  checkText("feedback", ".ev-result p", [trial.feedback?.[policy]?.text ?? ""])
  checkText("target", ".ev-legend-item", [
    `${chart.referenceLine?.label}: ${goalText}`
  ])
  const table = [...headers, ...readings.flatMap((r) => r.cells)]
  checkText(
    "readings",
    ".ev-bars-head > span, .ev-category, .ev-measure",
    table
  )
  checkText("comparison", ".ev-chart-readout output", [
    readings[selected]?.comparison ??
      `Select a row to compare with ${goalText}.`
  ])
  checkText("table", ".ev-table caption, .ev-table th, .ev-table td", [
    chart.ariaLabel,
    "Category",
    ...table
  ])

  const rows = panel.querySelectorAll(".ev-bar-row")
  if (
    rows.length !== readings.length ||
    panel.querySelector(".ev-bars")?.getAttribute("aria-label") !==
      chart.ariaLabel ||
    panel.querySelector(
      "[aria-label]:not(.ev-bars, .ev-bar-row), [aria-labelledby]:not(.ev-choices)"
    ) ||
    panel
      .querySelector(".ev-chart-readout output")
      ?.getAttribute("aria-live") !== "polite"
  )
    report("description")
  const heads = panel.querySelectorAll(".ev-bars-head > span")
  const origins: number[] = []
  const gridRounding = 1 / 64
  let scale: { fraction: number; pixelsPerCount: number } | undefined
  for (const [i, { name, counts, description }] of readings.entries()) {
    const row = rows[i]
    if (
      row?.getAttribute("aria-label") !== description ||
      row?.getAttribute("aria-pressed") !== String(i === selected) ||
      row?.closest('[aria-hidden="true"]')
    )
      report(`description for ${name}`)
    if (!row) continue
    const lanes = row.querySelectorAll("svg")
    const measures = row.querySelectorAll(".ev-measure")
    const { top, bottom } = row.getBoundingClientRect()
    const inRow = (el: Element | null | undefined) => {
      const box = el?.getBoundingClientRect()
      const middle = box ? (box.top + box.bottom) / 2 : NaN
      return middle > top && middle < bottom
    }
    const inColumn = (el: Element | undefined, j: number) => {
      const box = el?.getBoundingClientRect()
      const head = heads[j]?.getBoundingClientRect()
      const middle = box ? (box.left + box.right) / 2 : NaN
      return head && middle > head.left && middle < head.right
    }
    if (
      !inRow(row.querySelector(".ev-category")) ||
      counts.some((_, j) =>
        [lanes[j], measures[j]].some((el) => !inRow(el) || !inColumn(el, j))
      )
    )
      report(`place of ${name}`)
    for (const [j, count] of counts.entries()) {
      const lane = lanes[j]
      const mark = lane?.querySelector(".ev-target")
      if (!lane || !mark || !visiblePaint(getComputedStyle(mark).stroke)) {
        report(`marker for ${name}`)
        continue
      }
      const target = mark.getBoundingClientRect()
      const { left, width } = lane.getBoundingClientRect()
      const span = target.left - left
      const fraction = span / width
      scale ??= { fraction, pixelsPerCount: span / goal }
      origins[j] ??= left
      const rect = lane.querySelector("rect")
      const bar = rect?.getBoundingClientRect()
      const tolerance = width * 0.00001
      const scaleTolerance = gridRounding + tolerance
      if (
        !Number.isFinite(fraction) ||
        fraction <= 0 ||
        Math.abs(fraction - scale.fraction) > 0.00001 ||
        Math.abs(left - origins[j]) > tolerance ||
        Math.abs(span - goal * scale.pixelsPerCount) > scaleTolerance ||
        (count === 0
          ? bar !== undefined
          : !rect ||
            !bar ||
            !visiblePaint(getComputedStyle(rect).fill) ||
            Math.abs(bar.left - left) > tolerance ||
            Math.abs(bar.width - count * scale.pixelsPerCount) > scaleTolerance)
      )
        report(`bar for ${name}`)
    }
  }
  return issues
}
