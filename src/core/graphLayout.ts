import type { GraphEdge, GraphNode } from "../schema/blocks.js"

export type LayoutOrientation = "horizontal" | "vertical"

export interface PositionedGraphNode {
  readonly node: GraphNode
  readonly id: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly rank: number
  readonly order: number
}

export interface PositionedGraphEdge {
  readonly edge: GraphEdge
  readonly from: string
  readonly to: string
  readonly d: string
  readonly lx: number
  readonly ly: number
  readonly isBackEdge: boolean
}

export interface GraphLayout {
  readonly width: number
  readonly height: number
  readonly orientation: LayoutOrientation
  readonly nodes: ReadonlyArray<PositionedGraphNode>
  readonly edges: ReadonlyArray<PositionedGraphEdge>
}

const NODE_W = 164
const NODE_H = 56
const H_COL_GAP = 64
const H_ROW_GAP = 24
const V_COL_GAP = 32
const V_ROW_GAP = 56
const V_SUBROW_GAP = 20
const PAD = 24

const cubicPoint = (
  t: number,
  p0: number,
  p1: number,
  p2: number,
  p3: number
): number => {
  const mt = 1 - t
  return (
    mt * mt * mt * p0 +
    3 * mt * mt * t * p1 +
    3 * mt * t * t * p2 +
    t * t * t * p3
  )
}

const round1 = (n: number): number => Math.round(n * 10) / 10

const detectBackEdges = (
  nodeIds: ReadonlyArray<string>,
  edges: ReadonlyArray<GraphEdge>
): ReadonlySet<number> => {
  const outEdges = new Map<
    string,
    Array<{ readonly to: string; readonly idx: number }>
  >()
  for (const id of nodeIds) {
    outEdges.set(id, [])
  }
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i]
    if (e === undefined) continue
    outEdges.get(e.from)?.push({ to: e.to, idx: i })
  }

  // 0 = unvisited, 1 = visiting (on stack), 2 = done
  const state = new Map<string, number>()
  const backEdges = new Set<number>()

  const dfs = (u: string): void => {
    state.set(u, 1)
    const neighbors = outEdges.get(u) ?? []
    for (const { to, idx } of neighbors) {
      const st = state.get(to) ?? 0
      if (st === 1) {
        backEdges.add(idx)
      } else if (st === 0) {
        dfs(to)
      }
    }
    state.set(u, 2)
  }

  for (const id of nodeIds) {
    if ((state.get(id) ?? 0) === 0) {
      dfs(id)
    }
  }

  return backEdges
}

const computeRanks = (
  nodeIds: ReadonlyArray<string>,
  edges: ReadonlyArray<GraphEdge>,
  backEdges: ReadonlySet<number>
): Map<string, number> => {
  const inDegree = new Map<string, number>()
  const adj = new Map<string, Array<string>>()
  const rank = new Map<string, number>()

  for (const id of nodeIds) {
    inDegree.set(id, 0)
    adj.set(id, [])
    rank.set(id, 0)
  }

  for (let i = 0; i < edges.length; i += 1) {
    if (backEdges.has(i)) continue
    const e = edges[i]
    if (e === undefined) continue
    adj.get(e.from)?.push(e.to)
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1)
  }

  const queue: Array<string> = []
  for (const id of nodeIds) {
    if ((inDegree.get(id) ?? 0) === 0) {
      queue.push(id)
    }
  }

  let head = 0
  while (head < queue.length) {
    const u = queue[head]
    head += 1
    if (u === undefined) continue
    const uRank = rank.get(u) ?? 0
    for (const v of adj.get(u) ?? []) {
      const nextRank = uRank + 1
      if (nextRank > (rank.get(v) ?? 0)) {
        rank.set(v, nextRank)
      }
      const deg = (inDegree.get(v) ?? 1) - 1
      inDegree.set(v, deg)
      if (deg === 0) {
        queue.push(v)
      }
    }
  }

  return rank
}

interface RawRoutedEdge {
  readonly edge: GraphEdge
  readonly from: string
  readonly to: string
  readonly x1: number
  readonly y1: number
  readonly cx1: number
  readonly cy1: number
  readonly cx2: number
  readonly cy2: number
  readonly x2: number
  readonly y2: number
  readonly lx: number
  readonly ly: number
  readonly isBackEdge: boolean
}

const routeEdgeRaw = (
  edge: GraphEdge,
  src: PositionedGraphNode,
  dst: PositionedGraphNode,
  orientation: LayoutOrientation,
  isBackEdge: boolean
): RawRoutedEdge => {
  if (src.id === dst.id) {
    const x1 = round1(src.x + src.width)
    const y1 = round1(src.y + src.height * 0.3)
    const x2 = round1(src.x + src.width)
    const y2 = round1(src.y + src.height * 0.7)
    const cx = round1(x1 + 42)
    const cy1 = round1(y1 - 24)
    const cy2 = round1(y2 + 24)
    const lx = round1(cubicPoint(0.5, x1, cx, cx, x2) + 8)
    const ly = round1(cubicPoint(0.5, y1, cy1, cy2, y2))
    return {
      edge,
      from: edge.from,
      to: edge.to,
      x1,
      y1,
      cx1: cx,
      cy1,
      cx2: cx,
      cy2,
      x2,
      y2,
      lx,
      ly,
      isBackEdge: true
    }
  }

  if (orientation === "horizontal") {
    if (isBackEdge || dst.x <= src.x) {
      const x1 = round1(src.x + src.width / 2)
      const y1 = round1(src.y)
      const x2 = round1(dst.x + dst.width / 2)
      const y2 = round1(dst.y)
      const arc = Math.min(80, Math.max(40, Math.abs(x1 - x2) * 0.18))
      const topY = round1(Math.min(y1, y2) - arc)
      const lx = round1(cubicPoint(0.5, x1, x1, x2, x2))
      const ly = round1(cubicPoint(0.5, y1, topY, topY, y2))
      return {
        edge,
        from: edge.from,
        to: edge.to,
        x1,
        y1,
        cx1: x1,
        cy1: topY,
        cx2: x2,
        cy2: topY,
        x2,
        y2,
        lx,
        ly,
        isBackEdge
      }
    }

    const x1 = round1(src.x + src.width)
    const y1 = round1(src.y + src.height / 2)
    const x2 = round1(dst.x)
    const y2 = round1(dst.y + dst.height / 2)
    const dx = round1(Math.max(32, Math.abs(x2 - x1) * 0.45))
    const cx1 = round1(x1 + dx)
    const cx2 = round1(x2 - dx)
    const lx = round1(cubicPoint(0.5, x1, cx1, cx2, x2))
    const ly = round1(cubicPoint(0.5, y1, y1, y2, y2))
    return {
      edge,
      from: edge.from,
      to: edge.to,
      x1,
      y1,
      cx1,
      cy1: y1,
      cx2,
      cy2: y2,
      x2,
      y2,
      lx,
      ly,
      isBackEdge
    }
  }

  // Vertical layout
  if (isBackEdge || dst.y <= src.y) {
    const x1 = round1(src.x + src.width)
    const y1 = round1(src.y + src.height / 2)
    const x2 = round1(dst.x + dst.width)
    const y2 = round1(dst.y + dst.height / 2)
    const sideX = round1(Math.max(x1, x2) + 46)
    const lx = round1(cubicPoint(0.5, x1, sideX, sideX, x2))
    const ly = round1(cubicPoint(0.5, y1, y1, y2, y2))
    return {
      edge,
      from: edge.from,
      to: edge.to,
      x1,
      y1,
      cx1: sideX,
      cy1: y1,
      cx2: sideX,
      cy2: y2,
      x2,
      y2,
      lx,
      ly,
      isBackEdge
    }
  }

  const x1 = round1(src.x + src.width / 2)
  const y1 = round1(src.y + src.height)
  const x2 = round1(dst.x + dst.width / 2)
  const y2 = round1(dst.y)
  const dy = round1(Math.max(24, Math.abs(y2 - y1) * 0.45))
  const cy1 = round1(y1 + dy)
  const cy2 = round1(y2 - dy)
  if (dst.rank - src.rank > 1) {
    const swingX =
      x1 >= x2
        ? round1(Math.max(src.x + src.width, dst.x + dst.width) + 46)
        : round1(Math.min(src.x, dst.x) - 46)
    const lx = round1(cubicPoint(0.5, x1, swingX, swingX, x2))
    const ly = round1(cubicPoint(0.5, y1, cy1, cy2, y2))
    return {
      edge,
      from: edge.from,
      to: edge.to,
      x1,
      y1,
      cx1: swingX,
      cy1,
      cx2: swingX,
      cy2,
      x2,
      y2,
      lx,
      ly,
      isBackEdge
    }
  }
  const lx = round1(cubicPoint(0.5, x1, x1, x2, x2))
  const ly = round1(cubicPoint(0.5, y1, cy1, cy2, y2))
  return {
    edge,
    from: edge.from,
    to: edge.to,
    x1,
    y1,
    cx1: x1,
    cy1,
    cx2: x2,
    cy2,
    x2,
    y2,
    lx,
    ly,
    isBackEdge
  }
}

export const computeGraphLayout = (
  nodes: ReadonlyArray<GraphNode>,
  edges: ReadonlyArray<GraphEdge>,
  containerWidth = 760
): GraphLayout => {
  if (nodes.length === 0) {
    return {
      width: Math.max(containerWidth, 0),
      height: 0,
      orientation: "horizontal",
      nodes: [],
      edges: []
    }
  }

  const nodeIds = nodes.map((n) => n.id)
  const nodeIdSet = new Set(nodeIds)
  const validEdges = edges.filter(
    (e) => nodeIdSet.has(e.from) && nodeIdSet.has(e.to)
  )

  const backEdges = detectBackEdges(nodeIds, validEdges)
  const rankMap = computeRanks(nodeIds, validEdges, backEdges)

  let maxRank = 0
  for (const r of rankMap.values()) {
    if (r > maxRank) maxRank = r
  }
  const ranks = maxRank + 1

  const layers: Array<Array<GraphNode>> = Array.from(
    { length: ranks },
    () => []
  )
  for (const node of nodes) {
    const r = rankMap.get(node.id) ?? 0
    layers[r]?.push(node)
  }

  const requiredHorizontalWidth =
    ranks * NODE_W + (ranks - 1) * H_COL_GAP + PAD * 2
  const orientation: LayoutOrientation =
    containerWidth >= 520 &&
    requiredHorizontalWidth <= Math.max(containerWidth, 680)
      ? "horizontal"
      : "vertical"

  const positionedNodes: Array<PositionedGraphNode> = []
  const positionedById = new Map<string, PositionedGraphNode>()
  let layoutWidth = 0
  let layoutHeight = 0

  if (orientation === "horizontal") {
    let maxLayerCount = 1
    for (const layer of layers) {
      if (layer.length > maxLayerCount) maxLayerCount = layer.length
    }
    const contentHeight =
      maxLayerCount * NODE_H + (maxLayerCount - 1) * H_ROW_GAP
    layoutWidth = requiredHorizontalWidth
    layoutHeight = contentHeight + PAD * 2

    for (let r = 0; r < layers.length; r += 1) {
      const layer = layers[r] ?? []
      const layerHeight = layer.length * NODE_H + (layer.length - 1) * H_ROW_GAP
      const startY = PAD + (contentHeight - layerHeight) / 2
      const x = PAD + r * (NODE_W + H_COL_GAP)

      for (let order = 0; order < layer.length; order += 1) {
        const node = layer[order]
        if (node === undefined) continue
        const y = startY + order * (NODE_H + H_ROW_GAP)
        const pNode: PositionedGraphNode = {
          node,
          id: node.id,
          x: round1(x),
          y: round1(y),
          width: NODE_W,
          height: NODE_H,
          rank: r,
          order
        }
        positionedNodes.push(pNode)
        positionedById.set(node.id, pNode)
      }
    }
  } else {
    const maxCols = layers.some((layer) => layer.length > 1) ? 2 : 1
    const contentWidth = maxCols * NODE_W + (maxCols - 1) * V_COL_GAP
    layoutWidth = contentWidth + PAD * 2
    let currentY = PAD

    for (let r = 0; r < layers.length; r += 1) {
      const layer = layers[r] ?? []
      if (r > 0) {
        currentY += V_ROW_GAP
      }
      const subRows = Math.ceil(layer.length / 2)
      for (let sr = 0; sr < subRows; sr += 1) {
        if (sr > 0) {
          currentY += V_SUBROW_GAP
        }
        const rowNodes = layer.slice(sr * 2, sr * 2 + 2)
        const rowWidth =
          rowNodes.length * NODE_W + (rowNodes.length - 1) * V_COL_GAP
        const startX = PAD + (contentWidth - rowWidth) / 2

        for (let c = 0; c < rowNodes.length; c += 1) {
          const node = rowNodes[c]
          if (node === undefined) continue
          const order = sr * 2 + c
          const pNode: PositionedGraphNode = {
            node,
            id: node.id,
            x: round1(startX + c * (NODE_W + V_COL_GAP)),
            y: round1(currentY),
            width: NODE_W,
            height: NODE_H,
            rank: r,
            order
          }
          positionedNodes.push(pNode)
          positionedById.set(node.id, pNode)
        }
        currentY += NODE_H
      }
    }

    layoutHeight = currentY + PAD
  }

  const rawEdges: Array<RawRoutedEdge> = []
  for (let i = 0; i < validEdges.length; i += 1) {
    const edge = validEdges[i]
    if (edge === undefined) continue
    const src = positionedById.get(edge.from)
    const dst = positionedById.get(edge.to)
    if (src === undefined || dst === undefined) continue
    rawEdges.push(routeEdgeRaw(edge, src, dst, orientation, backEdges.has(i)))
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = 0
  let maxY = 0

  for (const pn of positionedNodes) {
    minX = Math.min(minX, pn.x)
    minY = Math.min(minY, pn.y)
    maxX = Math.max(maxX, pn.x + pn.width)
    maxY = Math.max(maxY, pn.y + pn.height)
  }

  for (const re of rawEdges) {
    const labelHalfW =
      re.edge.label !== undefined
        ? Math.max(24, re.edge.label.length * 3.8 + 10)
        : 12
    const labelHalfH = re.edge.label !== undefined ? 12 : 4
    minX = Math.min(minX, re.x1, re.x2, re.cx1, re.cx2, re.lx - labelHalfW)
    maxX = Math.max(maxX, re.x1, re.x2, re.cx1, re.cx2, re.lx + labelHalfW)
    minY = Math.min(minY, re.y1, re.y2, re.cy1, re.cy2, re.ly - labelHalfH)
    maxY = Math.max(maxY, re.y1, re.y2, re.cy1, re.cy2, re.ly + labelHalfH)
  }

  const shiftX = Number.isFinite(minX) && minX < PAD ? round1(PAD - minX) : 0
  const shiftY = Number.isFinite(minY) && minY < PAD ? round1(PAD - minY) : 0

  const shiftedNodes: Array<PositionedGraphNode> =
    shiftX === 0 && shiftY === 0
      ? positionedNodes
      : positionedNodes.map((pn) => ({
          ...pn,
          x: round1(pn.x + shiftX),
          y: round1(pn.y + shiftY)
        }))

  const positionedEdges: Array<PositionedGraphEdge> = rawEdges.map((re) => {
    const x1 = round1(re.x1 + shiftX)
    const y1 = round1(re.y1 + shiftY)
    const cx1 = round1(re.cx1 + shiftX)
    const cy1 = round1(re.cy1 + shiftY)
    const cx2 = round1(re.cx2 + shiftX)
    const cy2 = round1(re.cy2 + shiftY)
    const x2 = round1(re.x2 + shiftX)
    const y2 = round1(re.y2 + shiftY)
    return {
      edge: re.edge,
      from: re.from,
      to: re.to,
      d: `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`,
      lx: round1(re.lx + shiftX),
      ly: round1(re.ly + shiftY),
      isBackEdge: re.isBackEdge
    }
  })

  layoutWidth = Math.max(layoutWidth + shiftX, maxX + shiftX + PAD)
  layoutHeight = Math.max(layoutHeight + shiftY, maxY + shiftY + PAD)

  return {
    width: round1(layoutWidth),
    height: round1(layoutHeight),
    orientation,
    nodes: shiftedNodes,
    edges: positionedEdges
  }
}

export const computeBlastRadius = (
  nodeId: string,
  edges: ReadonlyArray<GraphEdge>
): {
  readonly upstream: ReadonlySet<string>
  readonly downstream: ReadonlySet<string>
} => {
  const forward = new Map<string, Array<string>>()
  const backward = new Map<string, Array<string>>()

  for (const e of edges) {
    let f = forward.get(e.from)
    if (f === undefined) {
      f = []
      forward.set(e.from, f)
    }
    f.push(e.to)

    let b = backward.get(e.to)
    if (b === undefined) {
      b = []
      backward.set(e.to, b)
    }
    b.push(e.from)
  }

  const bfs = (adj: Map<string, Array<string>>): ReadonlySet<string> => {
    const visited = new Set<string>()
    const queue: Array<string> = [nodeId]
    let head = 0

    while (head < queue.length) {
      const cur = queue[head]
      head += 1
      if (cur === undefined) continue
      for (const next of adj.get(cur) ?? []) {
        if (next === nodeId || visited.has(next)) continue
        visited.add(next)
        queue.push(next)
      }
    }
    return visited
  }

  return {
    upstream: bfs(backward),
    downstream: bfs(forward)
  }
}
