import * as Html from "@effect/ui/html/Html"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"
import { computeBlastRadius, computeGraphLayout } from "../core/graphLayout.js"
import { GraphBlockSchema } from "../schema/blocks.js"
import type { GraphNode } from "../schema/blocks.js"
import { renderBadges, toneColors } from "./helpers.js"

const OrientationOverrideSchema = Schema.Literals([
  "auto",
  "horizontal",
  "vertical"
])

const GraphPropsSchema = Schema.Struct({
  block: GraphBlockSchema
})

const GraphModelSchema = Schema.Struct({
  activeGroup: Schema.String,
  selectedNodeId: Schema.String,
  zoom: Schema.Finite,
  panX: Schema.Finite,
  panY: Schema.Finite,
  orientationOverride: OrientationOverrideSchema
})

const GraphMessage = UiSchema.TaggedEnum({
  SelectGroup: { group: Schema.String },
  SelectNode: { nodeId: Schema.String },
  ZoomIn: {},
  ZoomOut: {},
  ZoomFit: {},
  CycleOrientation: {},
  Reset: {}
})

const clampZoom = (z: number): number =>
  Math.round(Math.max(0.5, Math.min(2, z)) * 100) / 100

const estimatePillWidth = (text: string): number =>
  Math.max(42, text.length * 7.2 + 14)

const nextOrientation = (
  current: "auto" | "horizontal" | "vertical"
): "auto" | "horizontal" | "vertical" => {
  switch (current) {
    case "auto":
      return "vertical"
    case "vertical":
      return "horizontal"
    case "horizontal":
      return "auto"
  }
}

const orientationLabel = (
  current: "auto" | "horizontal" | "vertical"
): string => {
  switch (current) {
    case "auto":
      return "Auto"
    case "vertical":
      return "Vertical"
    case "horizontal":
      return "Horizontal"
  }
}

const GraphDef = Html.component({
  name: "GraphView",
  props: GraphPropsSchema,
  model: GraphModelSchema,
  message: GraphMessage
})

export const GraphView = GraphDef.make({
  init: () => ({
    activeGroup: "",
    selectedNodeId: "",
    zoom: 1,
    panX: 0,
    panY: 0,
    orientationOverride: "auto"
  }),
  update: {
    SelectGroup: ($, { group }) => $.evolve({ activeGroup: group }),
    SelectNode: ($, { nodeId }) =>
      $.evolve({
        selectedNodeId: $.model.selectedNodeId === nodeId ? "" : nodeId
      }),
    ZoomIn: ($) => $.evolve({ zoom: clampZoom($.model.zoom + 0.2) }),
    ZoomOut: ($) => $.evolve({ zoom: clampZoom($.model.zoom - 0.2) }),
    ZoomFit: ($) => $.evolve({ zoom: 1, panX: 0, panY: 0 }),
    CycleOrientation: ($) =>
      $.evolve({
        orientationOverride: nextOrientation($.model.orientationOverride)
      }),
    Reset: ($) =>
      $.evolve({
        activeGroup: "",
        selectedNodeId: "",
        zoom: 1,
        panX: 0,
        panY: 0,
        orientationOverride: "auto"
      })
  },
  view: (h, model) => {
    const { block } = h.props
    const containerWidth = Match.value(model.orientationOverride).pipe(
      Match.when("vertical", () => 320),
      Match.when("horizontal", () => 10000),
      Match.when("auto", () => 760),
      Match.exhaustive
    )
    const layout = computeGraphLayout(block.nodes, block.edges, containerWidth)
    const groups = block.groups ?? []

    const nodeMap = new Map<string, GraphNode>()
    for (const n of block.nodes) {
      nodeMap.set(n.id, n)
    }

    const selectedNode =
      model.selectedNodeId.length > 0
        ? nodeMap.get(model.selectedNodeId)
        : undefined
    const blast =
      selectedNode !== undefined
        ? computeBlastRadius(selectedNode.id, block.edges)
        : undefined

    const rawW = Math.max(320, layout.width)
    const rawH = Math.max(120, layout.height)
    const scaledW = Math.round(rawW * model.zoom)
    const scaledH = Math.round(rawH * model.zoom)

    const isNodeDimmed = (node: GraphNode): boolean => {
      if (model.activeGroup.length > 0 && node.group !== model.activeGroup) {
        return true
      }
      if (selectedNode !== undefined && blast !== undefined) {
        return (
          node.id !== selectedNode.id &&
          !blast.upstream.has(node.id) &&
          !blast.downstream.has(node.id)
        )
      }
      return false
    }

    return h.section.class("ev-panel").children(
      h.div
        .class("ev-panel-head")
        .children(
          h.div.children(
            h.h2.class("ev-title").children(block.title),
            block.subtitle !== undefined &&
              h.p.class("ev-sub").children(block.subtitle)
          ),
          renderBadges(h, block.badges)
        ),
      h.div.class("ev-toolbar").children(
        h.div.class("ev-toolbar-group").children(
          groups.length > 0 &&
            h.button
              .class("ev-chip")
              .attr("type", "button")
              .attr("aria-pressed", String(model.activeGroup === ""))
              .on("click", GraphMessage.SelectGroup({ group: "" }))
              .children("All"),
          ...groups.map((g) =>
            h.button
              .class("ev-chip")
              .attr("type", "button")
              .attr("aria-pressed", String(model.activeGroup === g.id))
              .on("click", GraphMessage.SelectGroup({ group: g.id }))
              .children(g.label)
          )
        ),
        h.div.class("ev-toolbar-group").children(
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .attr("aria-label", "Zoom out")
            .disabled(model.zoom <= 0.5)
            .on("click", GraphMessage.ZoomOut())
            .children("−"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .on("click", GraphMessage.ZoomFit())
            .children(
              model.zoom === 1
                ? "Fit"
                : `${String(Math.round(model.zoom * 100))}%`
            ),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .attr("aria-label", "Zoom in")
            .disabled(model.zoom >= 2)
            .on("click", GraphMessage.ZoomIn())
            .children("+"),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .on("click", GraphMessage.CycleOrientation())
            .children(`Layout: ${orientationLabel(model.orientationOverride)}`),
          h.button
            .class("ev-btn")
            .attr("type", "button")
            .disabled(
              model.activeGroup === "" &&
                model.selectedNodeId === "" &&
                model.zoom === 1 &&
                model.panX === 0 &&
                model.panY === 0 &&
                model.orientationOverride === "auto"
            )
            .on("click", GraphMessage.Reset())
            .children("Reset")
        )
      ),
      h.div
        .class("ev-canvas")
        .attrs(
          model.zoom > 1 ? { style: "overflow: auto; max-height: 540px;" } : {}
        )
        .children(
          h.svg
            .attrs({
              width: String(scaledW),
              height: String(scaledH),
              viewBox: `0 0 ${String(rawW)} ${String(rawH)}`,
              role: "img",
              "aria-label": block.ariaLabel
            })
            .children(
              h.g.children(
                ...layout.edges.map((pe) => {
                  const srcNode = nodeMap.get(pe.from)
                  const dstNode = nodeMap.get(pe.to)
                  const dimmed =
                    (srcNode !== undefined && isNodeDimmed(srcNode)) ||
                    (dstNode !== undefined && isNodeDimmed(dstNode))
                  const highlighted =
                    selectedNode !== undefined &&
                    blast !== undefined &&
                    !dimmed &&
                    (pe.from === selectedNode.id ||
                      pe.to === selectedNode.id ||
                      (blast.upstream.has(pe.from) &&
                        (blast.upstream.has(pe.to) ||
                          pe.to === selectedNode.id)) ||
                      ((blast.downstream.has(pe.from) ||
                        pe.from === selectedNode.id) &&
                        blast.downstream.has(pe.to)))
                  const stroke = highlighted
                    ? "var(--ev-accent)"
                    : "var(--ev-border-strong)"

                  return h.g.attrs(dimmed ? { opacity: "0.25" } : {}).children(
                    h.path.attrs({
                      d: pe.d,
                      fill: "none",
                      stroke,
                      "stroke-width": highlighted ? "2" : "1.5",
                      ...(pe.edge.style === "dashed" || pe.isBackEdge
                        ? { "stroke-dasharray": "5 4" }
                        : {})
                    })
                  )
                })
              ),
              h.g.children(
                ...layout.nodes.map((pn) => {
                  const isSelected = pn.id === model.selectedNodeId
                  const isUp = blast?.upstream.has(pn.id) === true
                  const isDown = blast?.downstream.has(pn.id) === true
                  const dimmed = isNodeDimmed(pn.node)
                  const palette = isSelected
                    ? toneColors("accent")
                    : isUp
                      ? toneColors("warn")
                      : isDown
                        ? toneColors("ok")
                        : toneColors(pn.node.tone)
                  const cx = pn.x + pn.width / 2
                  const cy = pn.y + pn.height / 2

                  return h.g
                    .attrs({
                      style: "cursor: pointer",
                      ...(dimmed ? { opacity: "0.28" } : {})
                    })
                    .on("click", GraphMessage.SelectNode({ nodeId: pn.id }))
                    .children(
                      h.rect.attrs({
                        x: String(pn.x),
                        y: String(pn.y),
                        width: String(pn.width),
                        height: String(pn.height),
                        rx: "9",
                        fill: palette.fill,
                        stroke: palette.stroke,
                        "stroke-width": isSelected ? "2.5" : "1.5"
                      }),
                      h.svgText
                        .attrs({
                          x: String(cx),
                          y: String(
                            pn.node.sub !== undefined ? cy - 3 : cy + 4
                          ),
                          "text-anchor": "middle",
                          "font-size": "13",
                          "font-weight": isSelected ? "600" : "500",
                          fill: palette.text
                        })
                        .children(pn.node.label),
                      pn.node.sub !== undefined &&
                        h.svgText
                          .attrs({
                            x: String(cx),
                            y: String(cy + 14),
                            "text-anchor": "middle",
                            "font-size": "12",
                            fill: "var(--ev-fg-muted)"
                          })
                          .children(pn.node.sub)
                    )
                })
              ),
              h.g.children(
                ...layout.edges.map((pe) => {
                  if (pe.edge.label === undefined) return false as const
                  const srcNode = nodeMap.get(pe.from)
                  const dstNode = nodeMap.get(pe.to)
                  const dimmed =
                    (srcNode !== undefined && isNodeDimmed(srcNode)) ||
                    (dstNode !== undefined && isNodeDimmed(dstNode))
                  const highlighted =
                    selectedNode !== undefined &&
                    blast !== undefined &&
                    !dimmed &&
                    (pe.from === selectedNode.id ||
                      pe.to === selectedNode.id ||
                      (blast.upstream.has(pe.from) &&
                        (blast.upstream.has(pe.to) ||
                          pe.to === selectedNode.id)) ||
                      ((blast.downstream.has(pe.from) ||
                        pe.from === selectedNode.id) &&
                        blast.downstream.has(pe.to)))
                  return h.g.attrs(dimmed ? { opacity: "0.25" } : {}).children(
                    h.rect.attrs({
                      x: String(pe.lx - estimatePillWidth(pe.edge.label) / 2),
                      y: String(pe.ly - 10),
                      width: String(estimatePillWidth(pe.edge.label)),
                      height: "20",
                      rx: "5",
                      fill: highlighted
                        ? "var(--ev-accent-tint)"
                        : "var(--ev-code-bg)",
                      stroke: highlighted
                        ? "var(--ev-accent)"
                        : "var(--ev-hairline)",
                      "stroke-width": "1"
                    }),
                    h.svgText
                      .attrs({
                        x: String(pe.lx),
                        y: String(pe.ly + 4),
                        "text-anchor": "middle",
                        "font-size": "12",
                        "font-weight": highlighted ? "600" : "500",
                        fill: highlighted
                          ? "var(--ev-accent-text)"
                          : "var(--ev-fg)"
                      })
                      .children(pe.edge.label)
                  )
                })
              )
            )
        ),
      block.nodes.length > 0 &&
        h.div.class("ev-toolbar").children(
          h.div.class("ev-toolbar-group").children(
            ...block.nodes.map((node) =>
              h.button
                .class("ev-chip")
                .attr("type", "button")
                .attr("aria-pressed", String(model.selectedNodeId === node.id))
                .on("click", GraphMessage.SelectNode({ nodeId: node.id }))
                .children(node.label)
            )
          )
        ),
      h.div
        .class("ev-inspector")
        .children(
          selectedNode !== undefined && blast !== undefined
            ? h.div.children(
                h.strong(selectedNode.label),
                selectedNode.path !== undefined && " ",
                selectedNode.path !== undefined &&
                  h.span.class("ev-mono").children(selectedNode.path),
                selectedNode.desc !== undefined && ` — ${selectedNode.desc}`
              )
            : h.div.children(
                "Select a node to inspect its details and blast radius."
              ),
          selectedNode !== undefined && blast !== undefined
            ? h.div
                .class("ev-badges")
                .children(
                  h.span
                    .class("ev-badge", "ev-badge-warn")
                    .children(`Upstream: ${String(blast.upstream.size)}`),
                  h.span
                    .class("ev-badge", "ev-badge-ok")
                    .children(`Downstream: ${String(blast.downstream.size)}`)
                )
            : h.div
                .class("ev-badges")
                .children(
                  h.span
                    .class("ev-badge")
                    .children(`${String(block.nodes.length)} nodes`),
                  h.span
                    .class("ev-badge")
                    .children(`${String(layout.edges.length)} edges`)
                )
        )
    )
  }
})
