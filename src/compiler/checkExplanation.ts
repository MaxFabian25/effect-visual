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
    const report = (what: string) =>
      issues.push(
        `Figure ${String(index + 1)} (${figure.getAttribute("data-ev-figure") ?? ""}): ${what}`
      )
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

      // Code may break inside a name, and any other word stays whole. The text of a drawing never wraps.
      if (parent.closest("code, .output, svg")) continue
      for (const { 0: word, index: start } of (node.textContent ?? "").matchAll(
        /\p{Script=Latin}+/gu
      )) {
        range.setStart(node, start)
        range.setEnd(node, start + word.length)
        const tops = [...range.getClientRects()].map(({ top }) => top)
        if (Math.max(...tops) - Math.min(...tops) > 2)
          report(
            `the word "${word}" is cut in two. Use a shorter one, or put a name from the code in backticks`
          )
      }
    }

    // The box of a line of text is a little taller than its letters, and two labels side by side need a small gap.
    const meets = (a: DOMRect, b: DOMRect, gap: number) =>
      a.left < b.right + gap &&
      b.left < a.right + gap &&
      a.top < b.bottom - 2 &&
      b.top < a.bottom - 2
    const all = [...labels.values()]
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1))
        if (a.lines.some((one) => b.lines.some((two) => meets(one, two, 2))))
          report(`overlapping labels "${a.text}" and "${b.text}"`)
    // A label with a background of its own breaks the line behind it.
    const breaksLine = (owner: Element) =>
      owner.hasAttribute("data-ev-over") &&
      getComputedStyle(owner).backgroundColor !== "rgba(0, 0, 0, 0)"
    for (const rule of figure.querySelectorAll("[data-ev-rule]")) {
      const box = rule.getBoundingClientRect()
      for (const [owner, { text, lines }] of labels)
        if (!breaksLine(owner) && lines.some((one) => meets(one, box, 0)))
          report(`a line crosses the label "${text}"`)
    }

    // The label of a line starts or ends at that line, so that nobody reads it at another value.
    for (const over of figure.querySelectorAll(".over")) {
      const edge = over.classList.contains("left") ? "right" : "left"
      const label = over.firstElementChild?.getBoundingClientRect()
      const line = over.parentElement
        ?.querySelector("[data-ev-rule]")
        ?.getBoundingClientRect()
      if (!label || !line || Math.abs(label[edge] - line[edge]) > 2)
        report(`the label "${over.textContent}" stands away from its line`)
    }

    for (const path of figure.querySelectorAll("path[data-ev-measure]")) {
      const screen = path.closest("svg")?.getScreenCTM()
      if (!screen) continue
      const box = path.getBoundingClientRect()
      for (const edge of ["left", "right"] as const) {
        const expected = path.getAttribute(`data-ev-${edge}`)
        const drawn = (box[edge] - screen.e) / screen.a
        if (expected !== null && Math.abs(drawn - Number(expected)) > 0.05)
          report(
            `the ${edge} edge of "${path.getAttribute("data-ev-measure") ?? ""}" is drawn at ${drawn.toFixed(1)} and belongs at ${Number(expected).toFixed(1)}`
          )
      }
    }

    // The right half of a pair is drawn over the left one, so text that leaves its half can vanish without overlapping.
    for (const half of figure.querySelectorAll(".half")) {
      const { left, right, top, bottom } = half.getBoundingClientRect()
      const { paddingLeft, paddingRight } = getComputedStyle(half)
      for (const [owner, { text, lines }] of labels)
        if (
          half.contains(owner) &&
          lines.some(
            (one) =>
              one.left < left + parseFloat(paddingLeft) - 1 ||
              one.right > right - parseFloat(paddingRight) + 1 ||
              one.top < top ||
              one.bottom > bottom
          )
        )
          report(`"${text}" leaves its half`)
    }
  }
  return issues
}
