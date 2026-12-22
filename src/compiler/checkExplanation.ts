/**
 * Runs inside the browser. A label is the text of an element marked `data-ev-label`, or of any other text in a
 * figure, so text that a view forgot to mark is compared too.
 */
export const checkExplanation = (page: Element): ReadonlyArray<string> => {
  const issues: Array<string> = []
  if (document.scripts.length > 0)
    issues.push("Explanation: the page has a script")
  for (const image of page.querySelectorAll("img"))
    if (image.naturalWidth === 0)
      issues.push(`Explanation: the image "${image.alt}" shows nothing`)

  const figures = page.querySelectorAll("[data-ev-figure]")
  if (figures.length === 0) issues.push("Explanation: the page has no figure")

  for (const [index, figure] of figures.entries()) {
    const labels = new Map<Element, { text: string; lines: Array<DOMRect> }>()
    const texts = document.createTreeWalker(figure, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const { currentNode: node } = texts
      const parent = node.parentElement
      const text = node.textContent?.trim() ?? ""
      if (!parent || text === "") continue
      const owner = parent.closest("[data-ev-label]") ?? parent
      const range = document.createRange()
      range.selectNodeContents(node)
      const label = labels.get(owner) ?? { text: "", lines: [] }
      label.text = `${label.text} ${text}`.trim()
      label.lines.push(
        ...(owner instanceof SVGElement
          ? [owner.getBoundingClientRect()]
          : range.getClientRects())
      )
      labels.set(owner, label)
    }

    // The box of a line of text is a little taller than its letters, and two labels side by side need a small gap.
    const meets = (a: DOMRect, b: DOMRect, gap: number) =>
      a.left < b.right + gap &&
      b.left < a.right + gap &&
      a.top < b.bottom - 2 &&
      b.top < a.bottom - 2
    const report = (what: string) =>
      issues.push(
        `Figure ${String(index + 1)} (${figure.getAttribute("data-ev-figure") ?? ""}): ${what}`
      )
    const all = [...labels.values()]
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1))
        if (a.lines.some((one) => b.lines.some((two) => meets(one, two, 2))))
          report(`overlapping labels "${a.text}" and "${b.text}"`)
    for (const rule of figure.querySelectorAll("[data-ev-rule]")) {
      const box = rule.getBoundingClientRect()
      for (const { text, lines } of all)
        if (lines.some((one) => meets(one, box, 0)))
          report(`a line crosses the label "${text}"`)
    }
  }
  return issues
}
