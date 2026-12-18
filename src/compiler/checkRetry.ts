import type { TimeoutSchema } from "../models/timeout.js"
import type { PlaygroundBlock } from "../schema/index.js"

export const checkRetry = (
  { initial, add }: typeof TimeoutSchema.Type,
  trial: PlaygroundBlock | undefined,
  policy: number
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
  const buttons = document.querySelectorAll(".ev-choices [role=radio]")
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
  const rows = document.querySelectorAll(".ev-bar-row")
  const results = document.querySelectorAll(".ev-result .ev-kpi")
  const format = (n: number) => n.toLocaleString("en-US")
  let marker: number | undefined
  if (
    document.querySelector(".ev-result p")?.textContent !==
    trial.feedback?.[policy]?.text
  )
    report("feedback")

  for (const [i, name] of chart.categories.entries()) {
    const saved = i === 0 ? initial : goal
    const after = policy === 1 ? goal : saved + add
    const values = [saved, after]
    const result = results[i]
    if (
      result?.querySelector("dt")?.textContent !== trial.outputs[i]?.label ||
      result?.querySelector("dd")?.textContent !== format(after)
    )
      report(`result for ${name}`)
    const row = rows[i]
    const readings = values.map(
      (value, j) => `${chart.series[j]?.name ?? ""} ${format(value)}`
    )
    if (
      row?.getAttribute("aria-label") !== `${name}: ${readings.join(" · ")}` ||
      row?.hasAttribute("aria-labelledby") ||
      row?.closest('[aria-hidden="true"]')
    )
      report(`description for ${name}`)
    if (!row) continue
    const lanes = row.querySelectorAll("svg")
    const labels = row.querySelectorAll(".ev-measure")
    for (const [j, count] of values.entries()) {
      if (labels[j]?.textContent !== format(count))
        report(`reading for ${name}`)
      const lane = lanes[j]
      const target = lane?.querySelector(".ev-target")?.getBoundingClientRect()
      if (!lane || !target) {
        report(`marker for ${name}`)
        continue
      }
      const { left, width } = lane.getBoundingClientRect()
      const fraction = (target.left - left) / width
      marker ??= fraction
      const unit = (marker * width) / goal
      const bar = lane.querySelector("rect")?.getBoundingClientRect()
      const tolerance = width * 0.00001
      if (
        !Number.isFinite(unit) ||
        unit <= 0 ||
        Math.abs(fraction - marker) > 0.00001 ||
        (count === 0
          ? bar !== undefined
          : !bar ||
            Math.abs(bar.left - left) > tolerance ||
            Math.abs(bar.width - count * unit) > tolerance)
      )
        report(`bar for ${name}`)
    }
  }
  return issues
}
