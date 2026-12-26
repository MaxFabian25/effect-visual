import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import { FsmBlockSchema } from "../schema/blocks.js"
import type { FsmState, FsmTransition } from "../schema/blocks.js"
import { toneColors } from "./helpers.js"

const FsmHistoryEntrySchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  event: Schema.String,
  guard: Schema.optional(Schema.String),
  action: Schema.optional(Schema.String)
})

const FsmPropsSchema = Schema.Struct({
  block: FsmBlockSchema
})

const FsmModelSchema = Schema.Struct({
  currentState: Schema.String,
  history: Schema.Array(FsmHistoryEntrySchema)
})

const FsmMessage = UiSchema.TaggedEnum({
  Fire: { transitionIndex: Schema.Finite },
  Undo: {},
  Reset: {}
})

interface Point {
  readonly x: number
  readonly y: number
}

interface PositionedEdgeLabel {
  readonly x: number
  readonly y: number
  readonly text: string
  readonly isLegal: boolean
}

const NODE_W = 128
const NODE_H = 46

const layoutStates = (
  states: ReadonlyArray<FsmState>
): {
  readonly width: number
  readonly height: number
  readonly positions: ReadonlyMap<string, Point>
} => {
  const count = states.length
  const positions = new Map<string, Point>()
  if (count === 0) {
    return { width: 640, height: 240, positions }
  }
  if (count === 1) {
    const first = states[0]
    if (first !== undefined) {
      positions.set(first.id, { x: 320, y: 150 })
    }
    return { width: 640, height: 260, positions }
  }
  if (count <= 6) {
    const width = 620
    const height = count <= 2 ? 240 : 340
    const cx = width / 2
    const cy = height / 2 + 12
    const rx = count <= 2 ? 190 : 220
    const ry = count <= 2 ? 0 : 108
    states.forEach((state, idx) => {
      const angle = -Math.PI + (2 * Math.PI * idx) / count
      positions.set(state.id, {
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle)
      })
    })
    return { width, height, positions }
  }

  const cols = 2
  const rows = Math.ceil(count / cols)
  const cellW = 180
  const cellH = 124
  const padX = 96
  const padY = 86
  const width = padX * 2 + (cols - 1) * cellW
  const height = padY * 2 + (rows - 1) * cellH
  states.forEach((state, idx) => {
    const row = Math.floor(idx / cols)
    const col = row % 2 === 0 ? idx % cols : cols - 1 - (idx % cols)
    positions.set(state.id, {
      x: padX + col * cellW,
      y: padY + row * cellH
    })
  })
  return { width, height, positions }
}

const rectBoundaryPoint = (center: Point, towards: Point): Point => {
  const dx = towards.x - center.x
  const dy = towards.y - center.y
  if (dx === 0 && dy === 0) return center
  const halfW = NODE_W / 2 + 4
  const halfH = NODE_H / 2 + 4
  const scaleX = dx === 0 ? Number.POSITIVE_INFINITY : halfW / Math.abs(dx)
  const scaleY = dy === 0 ? Number.POSITIVE_INFINITY : halfH / Math.abs(dy)
  const scale = Math.min(scaleX, scaleY)
  return {
    x: center.x + dx * scale,
    y: center.y + dy * scale
  }
}

const quadBezierPoint = (p0: Point, p1: Point, p2: Point, t: number): Point => {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y
  }
}

const arrowHeadPoints = (tip: Point, from: Point): string => {
  const dx = tip.x - from.x
  const dy = tip.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const px = -uy
  const py = ux
  const size = 9
  const halfW = 4.5
  const baseX = tip.x - ux * size
  const baseY = tip.y - uy * size
  return [
    `${String(tip.x)},${String(tip.y)}`,
    `${String(baseX + px * halfW)},${String(baseY + py * halfW)}`,
    `${String(baseX - px * halfW)},${String(baseY - py * halfW)}`
  ].join(" ")
}

interface EventChip {
  readonly key: string
  readonly label: string
  readonly transitionIndex: number
  readonly isLegal: boolean
}

const buildEventChips = (
  transitions: ReadonlyArray<FsmTransition>,
  currentState: string
): ReadonlyArray<EventChip> => {
  const byEvent = new Map<
    string,
    Array<{ readonly index: number; readonly t: FsmTransition }>
  >()
  transitions.forEach((t, index) => {
    const list = byEvent.get(t.event)
    if (list !== undefined) {
      list.push({ index, t })
    } else {
      byEvent.set(t.event, [{ index, t }])
    }
  })

  const chips: Array<EventChip> = []
  for (const [eventName, entries] of byEvent) {
    const legalEntries = entries.filter((e) => e.t.from === currentState)
    if (legalEntries.length > 1) {
      for (const entry of legalEntries) {
        const suffix =
          entry.t.guard !== undefined
            ? ` [${entry.t.guard}]`
            : ` → ${entry.t.to}`
        chips.push({
          key: `${eventName}-${String(entry.index)}`,
          label: `${eventName}${suffix}`,
          transitionIndex: entry.index,
          isLegal: true
        })
      }
    } else {
      const chosen = legalEntries[0] ?? entries[0]
      if (chosen !== undefined) {
        chips.push({
          key: eventName,
          label: eventName,
          transitionIndex: chosen.index,
          isLegal: legalEntries.length > 0
        })
      }
    }
  }
  return chips
}

const FsmDef = Html.component({
  name: "FsmView",
  props: FsmPropsSchema,
  model: FsmModelSchema,
  message: FsmMessage
})

export const FsmView = FsmDef.make({
  init: ($) => ({
    currentState: $.props.block.initial,
    history: []
  }),
  update: {
    Fire: ($, { transitionIndex }) => {
      const transition = $.props.block.transitions[transitionIndex]
      if (
        transition === undefined ||
        transition.from !== $.model.currentState
      ) {
        return $.model
      }
      const nextEntry = {
        from: transition.from,
        to: transition.to,
        event: transition.event,
        ...(transition.guard !== undefined ? { guard: transition.guard } : {}),
        ...(transition.action !== undefined
          ? { action: transition.action }
          : {})
      }
      return $.evolve({
        currentState: transition.to,
        history: (prev) => [...prev, nextEntry]
      })
    },
    Undo: ($) => {
      const last = $.model.history[$.model.history.length - 1]
      if (last === undefined) return $.model
      return $.evolve({
        currentState: last.from,
        history: (prev) => prev.slice(0, -1)
      })
    },
    Reset: ($) =>
      $.evolve({
        currentState: $.props.block.initial,
        history: []
      })
  },
  view: (h, model) => {
    const { block } = h.props
    const stateMap = new Map<string, FsmState>()
    const outgoing = new Map<
      string,
      Array<{ transition: FsmTransition; index: number }>
    >()
    for (const s of block.states) {
      stateMap.set(s.id, s)
      outgoing.set(s.id, [])
    }
    block.transitions.forEach((transition, index) =>
      outgoing.get(transition.from)?.push({ transition, index })
    )
    const currentStateObj = stateMap.get(model.currentState)
    const lastEntry = model.history[model.history.length - 1]
    const chips = buildEventChips(block.transitions, model.currentState)

    const { width, height, positions } = layoutStates(block.states)

    const pairKeys = new Set<string>()
    const sameDirCounts = new Map<string, number>()
    for (const t of block.transitions) {
      if (t.from !== t.to) {
        const key = `${t.from}->${t.to}`
        pairKeys.add(key)
        sameDirCounts.set(key, (sameDirCounts.get(key) ?? 0) + 1)
      }
    }
    const sameDirSeen = new Map<string, number>()
    const selfLoopSeen = new Map<string, number>()

    const edgeLabels: Array<PositionedEdgeLabel> = []

    const edgeElements = block.transitions.map((t, index) => {
      const pFrom = positions.get(t.from)
      const pTo = positions.get(t.to)
      if (pFrom === undefined || pTo === undefined) return false as const

      const isLegal = t.from === model.currentState
      const stroke = isLegal ? "var(--ev-accent)" : "var(--ev-fg-muted)"
      const strokeW = isLegal ? "2" : "1.5"
      const labelText = String(index + 1)

      if (t.from === t.to) {
        const seen = selfLoopSeen.get(t.from) ?? 0
        selfLoopSeen.set(t.from, seen + 1)
        const loopLift = 38 + seen * 22
        const startX = pFrom.x - 18
        const endX = pFrom.x + 18
        const topY = pFrom.y - NODE_H / 2
        const ctrlY = topY - loopLift
        const d = `M ${String(startX)} ${String(topY)} C ${String(startX - 24)} ${String(ctrlY)}, ${String(endX + 24)} ${String(ctrlY)}, ${String(endX)} ${String(topY - 2)}`
        const tip = { x: endX, y: topY - 2 }
        const tangentFrom = { x: endX + 10, y: topY - 14 }
        edgeLabels.push({
          x: pFrom.x,
          y: ctrlY + 6,
          text: labelText,
          isLegal
        })
        const selfGroup = h.g.attr(
          "style",
          isLegal ? "cursor: pointer" : "cursor: default"
        )
        return (
          isLegal
            ? selfGroup.on("click", FsmMessage.Fire({ transitionIndex: index }))
            : selfGroup
        ).children(
          h.path.attrs({
            d,
            fill: "none",
            stroke,
            "stroke-width": strokeW
          }),
          h.polygon.attrs({
            points: arrowHeadPoints(tip, tangentFrom),
            fill: stroke
          })
        )
      }

      const dirKey = `${t.from}->${t.to}`
      const revKey = `${t.to}->${t.from}`
      const isBidirectional = pairKeys.has(revKey)
      const dirTotal = sameDirCounts.get(dirKey) ?? 1
      const dirIndex = sameDirSeen.get(dirKey) ?? 0
      sameDirSeen.set(dirKey, dirIndex + 1)

      const baseBend = 34
      const parallelOffset = (dirIndex - (dirTotal - 1) / 2) * 26
      const bend = isBidirectional ? baseBend + dirIndex * 24 : parallelOffset

      const dx = pTo.x - pFrom.x
      const dy = pTo.y - pFrom.y
      const len = Math.hypot(dx, dy) || 1
      const nx = -dy / len
      const ny = dx / len

      const midX = (pFrom.x + pTo.x) / 2 + nx * bend
      const midY = (pFrom.y + pTo.y) / 2 + ny * bend
      const ctrl: Point = { x: midX, y: midY }

      const startPt = rectBoundaryPoint(pFrom, ctrl)
      const endPt = rectBoundaryPoint(pTo, ctrl)

      const tLabel = isBidirectional ? 0.34 : 0.5
      const labelPos = quadBezierPoint(startPt, ctrl, endPt, tLabel)
      edgeLabels.push({
        x: labelPos.x,
        y: labelPos.y,
        text: labelText,
        isLegal
      })

      const d = `M ${String(startPt.x)} ${String(startPt.y)} Q ${String(ctrl.x)} ${String(ctrl.y)} ${String(endPt.x)} ${String(endPt.y)}`
      const edgeGroup = h.g.attr(
        "style",
        isLegal ? "cursor: pointer" : "cursor: default"
      )
      return (
        isLegal
          ? edgeGroup.on("click", FsmMessage.Fire({ transitionIndex: index }))
          : edgeGroup
      ).children(
        h.path.attrs({
          d,
          fill: "none",
          stroke,
          "stroke-width": strokeW
        }),
        h.polygon.attrs({
          points: arrowHeadPoints(endPt, ctrl),
          fill: stroke
        })
      )
    })
    // Repeated arrows between the same states can put a number outside the states' own area.
    const top = Math.min(0, ...edgeLabels.map(({ y }) => y - 15))
    const drawn = Math.max(height, ...edgeLabels.map(({ y }) => y + 15)) - top

    return h.section.class("ev-panel ev-system ev-fsm").children(
      h.div
        .class("ev-panel-head")
        .children(
          h.div.children(
            h.h2.class("ev-title").children(block.title),
            block.subtitle !== undefined &&
              h.p.class("ev-sub").children(block.subtitle)
          )
        ),
      h.div
        .class("ev-canvas ev-fit")
        .attr("style", `--ev-diagram-width: ${String(width)}px`)
        .children(
          h.svg
            .attrs({
              width: String(width),
              height: String(drawn),
              viewBox: `0 ${String(top)} ${String(width)} ${String(drawn)}`,
              role: "img",
              "aria-label": block.ariaLabel
            })
            .children(
              h.g.children(...edgeElements),
              h.g.children(
                ...block.states.map((state) => {
                  const pos = positions.get(state.id)
                  if (pos === undefined) return false as const
                  const isActive = state.id === model.currentState
                  const isInitial = state.id === block.initial
                  const palette = isActive
                    ? toneColors(state.tone ?? "accent")
                    : toneColors(state.tone)
                  const x = pos.x - NODE_W / 2
                  const y = pos.y - NODE_H / 2
                  return h.g.children(
                    isActive &&
                      h.rect.attrs({
                        x: String(x - 4),
                        y: String(y - 4),
                        width: String(NODE_W + 8),
                        height: String(NODE_H + 8),
                        rx: "13",
                        fill: "none",
                        stroke: palette.stroke,
                        "stroke-width": "1.5",
                        "stroke-dasharray": "4 3"
                      }),
                    h.rect.attrs({
                      x: String(x),
                      y: String(y),
                      width: String(NODE_W),
                      height: String(NODE_H),
                      rx: "10",
                      fill: palette.fill,
                      stroke: palette.stroke,
                      "stroke-width": isActive ? "2.5" : "1.5"
                    }),
                    isInitial &&
                      h.circle.attrs({
                        cx: String(x + 12),
                        cy: String(pos.y),
                        r: "4",
                        fill: palette.stroke
                      }),
                    h.svgText
                      .attrs({
                        x: String(pos.x + (isInitial ? 4 : 0)),
                        y: String(pos.y + 4),
                        "text-anchor": "middle",
                        "font-size": "13",
                        "font-weight": isActive ? "600" : "500",
                        fill: palette.text
                      })
                      .children(state.label)
                  )
                })
              ),
              h.g.children(
                ...edgeLabels.map((lbl) => {
                  return h.g.children(
                    h.circle.attrs({
                      cx: String(lbl.x),
                      cy: String(lbl.y),
                      r: "14",
                      fill: lbl.isLegal
                        ? "var(--ev-accent-tint)"
                        : "var(--ev-code-bg)",
                      stroke: lbl.isLegal
                        ? "var(--ev-accent)"
                        : "var(--ev-hairline)",
                      "stroke-width": "1"
                    }),
                    h.svgText
                      .attrs({
                        x: String(lbl.x),
                        y: String(lbl.y),
                        "dominant-baseline": "central",
                        "text-anchor": "middle",
                        "font-size": "12",
                        "font-weight": lbl.isLegal ? "600" : "500",
                        fill: lbl.isLegal
                          ? "var(--ev-accent-text)"
                          : "var(--ev-fg)"
                      })
                      .children(lbl.text)
                  )
                })
              )
            )
        ),
      h.dl.class("ev-guide").children(
        ...block.states.map((state) =>
          h.div
            .attr(
              "aria-current",
              state.id === model.currentState ? "true" : "false"
            )
            .children(
              h.dt.children(
                h.strong.attr("data-ev-first-read", "").children(state.label),
                state.id === block.initial &&
                  h.span.class("ev-route").children("Initial state")
              ),
              h.dd.children(
                state.desc !== undefined &&
                  h.p.attr("data-ev-first-read", "").children(state.desc),
                ...(outgoing.get(state.id) ?? []).map(
                  ({ transition, index }) => {
                    const { event, to, guard, action } = transition
                    return h.p
                      .class("ev-transition")
                      .children(
                        h.span.class("ev-mono").children(String(index + 1)),
                        h.span
                          .attr("data-ev-first-read", "")
                          .children(
                            `${event}${guard ? " if " + guard : ""} → ${stateMap.get(to)?.label ?? to}`
                          ),
                        action !== undefined &&
                          h.span.attr("data-ev-first-read", "").children(action)
                      )
                  }
                )
              )
            )
        )
      ),
      h.div.class("ev-toolbar").children(
        h.div.class("ev-toolbar-group").children(
          h.span
            .class("ev-badge", "ev-badge-accent")
            .children(`State: ${currentStateObj?.label ?? model.currentState}`),
          ...chips.map((chip) =>
            h.button
              .class("ev-chip")
              .attr("type", "button")
              .attrs(chip.isLegal ? { "data-legal": "true" } : {})
              .disabled(!chip.isLegal)
              .on(
                "click",
                FsmMessage.Fire({ transitionIndex: chip.transitionIndex })
              )
              .children(chip.label)
          )
        ),
        h.div.class("ev-toolbar-group").children(
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(model.history.length === 0)
            .on("click", FsmMessage.Undo())
            .children("Undo"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(
              model.history.length === 0 && model.currentState === block.initial
            )
            .on("click", FsmMessage.Reset())
            .children("Reset")
        )
      ),
      lastEntry !== undefined &&
        h.div
          .class("ev-trace")
          .attr("role", "status")
          .children(
            h.span
              .class("ev-trace-step")
              .children(stateMap.get(block.initial)?.label ?? block.initial),
            ...model.history.flatMap((entry) => [
              h.span.children(`—${entry.event}→`),
              h.span
                .class("ev-trace-step")
                .children(stateMap.get(entry.to)?.label ?? entry.to)
            ]),
            lastEntry.guard !== undefined &&
              h.span.children(`guard: ${lastEntry.guard}`),
            lastEntry.action !== undefined &&
              h.span.children(`action: ${lastEntry.action}`)
          )
    )
  }
})
