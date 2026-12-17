import { BigDecimal } from "effect"
import type { FlowBlock } from "../schema/scenes.js"

const sum = (links: ReadonlyArray<{ readonly value: number }>) =>
  BigDecimal.toNumberUnsafe(
    BigDecimal.sumAll(
      links.map(({ value }) => BigDecimal.fromNumberUnsafe(value))
    )
  )

export const layoutFlow = (links: FlowBlock["links"]) => {
  const total = sum(links)
  const bandSpace = 10
  const bands = links.map((link) => ({
    ...link,
    height: (link.value / total) * bandSpace,
    left: 0,
    right: 0,
    sourceIndex: 0,
    sourceTotal: 0,
    destinationTotal: 0
  }))
  const group = (key: "from" | "to") => {
    const groups = new Map<string, typeof bands>()
    for (const band of bands) {
      const label = band[key]
      const existing = groups.get(label)
      if (existing) existing.push(band)
      else groups.set(label, [band])
    }
    return Array.from(groups, ([label, members]) => ({
      label,
      members,
      total: sum(members)
    }))
  }
  const sources = group("from")
  const destinations = group("to")
  const labelSpace = (nodes: typeof sources) =>
    nodes.reduce(
      (height, node) =>
        height +
        1.25 *
          (Math.ceil(node.label.length / 6) +
            Math.ceil(String(node.total).length / 6) +
            1),
      0
    )
  const space = Math.max(labelSpace(sources), labelSpace(destinations))
  const position = (nodes: typeof sources, side: "left" | "right") => {
    let offset = 0
    const padding = (space - labelSpace(nodes)) / nodes.length
    return nodes.map((node, index) => {
      const halfGap = (labelSpace([node]) + padding) / 2
      offset += halfGap
      const start = offset
      for (const band of node.members) {
        band[side] = offset
        if (side === "left") {
          band.sourceIndex = index
          band.sourceTotal = node.total
        } else {
          band.destinationTotal = node.total
        }
        offset += band.height
      }
      const centre = (start + offset) / 2
      offset += halfGap
      return { label: node.label, total: node.total, centre }
    })
  }
  return {
    total,
    height: bandSpace + space,
    sources: position(sources, "left"),
    destinations: position(destinations, "right"),
    bands
  }
}
