import type { FigureBlock } from "../schema/figure.js"

export const checkFigures = (
  blocks: ReadonlyArray<FigureBlock>,
  showsContent: (style: CSSStyleDeclaration) => boolean,
  visiblePaint: (color: string) => boolean
) => {
  const issues: Array<string> = []
  const reference = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "path"
  )
  const matchesPath = (path: SVGPathElement, d: string) => {
    if (path.getAttribute("d") !== d) return false
    reference.setAttribute("d", d)
    const length = path.getTotalLength()
    if (!length || length !== reference.getTotalLength()) return false
    const start = path.getPointAtLength(0)
    const expected = reference.getPointAtLength(0)
    return start.x === expected.x && start.y === expected.y
  }
  const matches = (scope: ParentNode, selector: string, value?: string) => {
    const nodes = scope.querySelectorAll(selector)
    return (
      nodes.length === (value === undefined ? 0 : 1) &&
      nodes[0]?.textContent === value
    )
  }
  const panels = document.querySelectorAll(".ev-panel:has(> .ev-frames)")
  if (panels.length > blocks.length)
    issues.push("Figure: unexpected extra panel")
  for (const [i, block] of blocks.entries()) {
    const panel = panels[i]
    if (!panel) {
      issues.push(`Figure "${block.title}": missing panel`)
      continue
    }
    if (
      !matches(panel, ":scope > .ev-title", block.title) ||
      !matches(panel, ":scope > .ev-sub", block.subtitle)
    )
      issues.push(`Figure "${block.title}": incorrect heading`)
    const frames = panel.querySelectorAll("[data-ev-frame]")
    if (frames.length > block.frames.length)
      issues.push(`Figure "${block.title}": unexpected extra frame`)
    for (const [index, frame] of block.frames.entries()) {
      const el = frames[index]
      const report = (what: string) =>
        issues.push(`Figure "${frame.label}": ${what}`)
      if (!el) {
        report("missing frame")
        continue
      }
      if (!matches(el, "figcaption > h3", frame.label))
        report("incorrect heading")
      if (!matches(el, "figcaption > .ev-equation", frame.equation))
        report("incorrect equation")
      if (!matches(el, "figcaption > p:not(.ev-equation)", frame.caption))
        report("incorrect caption")
      const art = frame.drawing
      if (!art) continue
      const svg = el.querySelector("svg")
      if (
        !svg ||
        svg.getAttribute("aria-label") !== art.alt ||
        svg.getAttribute("role") !== "img" ||
        svg.hasAttribute("aria-labelledby") ||
        svg.closest('[aria-hidden="true"]')
      )
        report("missing illustration or description")
      if (!svg) continue

      const screen = svg.getScreenCTM()
      if (
        svg.getAttribute("viewBox") !== `0 0 320 ${String(block.height)}` ||
        !screen ||
        screen.a <= 0 ||
        screen.b !== 0 ||
        screen.c !== 0 ||
        screen.d <= 0
      ) {
        report("invalid drawing coordinates")
        continue
      }
      const shifted = (mark: SVGGraphicsElement) => {
        const matrix = mark.getScreenCTM()
        return (
          !matrix ||
          (["a", "b", "c", "d", "e", "f"] as const).some(
            (key) => matrix[key] !== screen[key]
          )
        )
      }
      const paths = svg.querySelectorAll("path")
      if (paths.length !== art.paths.length)
        report("missing or extra drawing paths")
      for (const [j, { d, measure }] of art.paths.entries()) {
        const path = paths[j]
        if (!path) continue
        if (!matchesPath(path, d) || shifted(path))
          report(`incorrect geometry for path ${String(j + 1)}`)
        const style = getComputedStyle(path)
        const stroke =
          parseFloat(style.strokeWidth) > 0 &&
          Number(style.strokeOpacity) > 0 &&
          visiblePaint(style.stroke)
        const fill = Number(style.fillOpacity) > 0 && visiblePaint(style.fill)
        if (!stroke && !fill)
          report(`no visible paint on path ${String(j + 1)}`)

        const scale = art.scale
        if (!scale || !measure) continue
        const bounds = path.getBoundingClientRect()
        for (const edge of ["left", "right"] as const) {
          const value = measure[edge]
          if (value === undefined) continue
          const x = (bounds[edge] - screen.e) / screen.a
          const fraction = (x - scale.left) / (scale.right - scale.left)
          const range = scale.max - scale.min
          const expected = (value - scale.min) / range
          if (
            !Number.isFinite(fraction) ||
            Math.abs(fraction - expected) > 0.00001
          ) {
            const actual = Number((scale.min + fraction * range).toPrecision(8))
            report(
              `${measure.name} ${edge} edge at ${String(actual)} ${scale.unit}, expected ${String(value)} ${scale.unit}`
            )
          }
        }
      }
      const notes = art.notes ?? []
      const labels = [
        ...(art.labels ?? []),
        ...notes.map(({ x, y }, j) => ({
          x,
          y: y + 5,
          anchor: "middle",
          text: String(j + 1)
        }))
      ]
      const texts = svg.querySelectorAll("text")
      if (texts.length !== labels.length)
        report("missing or extra labels or note markers")
      for (const [j, label] of labels.entries()) {
        const text = texts[j]
        if (
          !text ||
          text.textContent !== label.text ||
          text.childElementCount ||
          text.getAttribute("x") !== String(label.x) ||
          text.getAttribute("y") !== String(label.y) ||
          text.matches("[dx], [dy], [rotate]") ||
          getComputedStyle(text).textAnchor !== (label.anchor ?? "start") ||
          shifted(text)
        )
          report(`incorrect label ${String(j + 1)} "${label.text}"`)
      }
      const circles = svg.querySelectorAll("circle")
      const items = el.querySelectorAll("ol > li")
      if (items.length !== notes.length || circles.length !== notes.length)
        report("missing or extra notes")
      for (const [j, note] of notes.entries()) {
        const li = items[j]
        const circle = circles[j]
        if (
          !li ||
          !circle ||
          !matches(li, "strong", note.label) ||
          !matches(li, "span", note.text) ||
          circle.getAttribute("cx") !== String(note.x) ||
          circle.getAttribute("cy") !== String(note.y) ||
          shifted(circle)
        )
          report(`incorrect note ${String(j + 1)}`)
        if (!li) continue
        const marker = getComputedStyle(li, "::marker")
        if (
          !showsContent(marker) ||
          (marker.content === "normal" &&
            getComputedStyle(li).listStyleType === "none")
        )
          report("missing note number")
      }
    }
  }
  return issues
}
