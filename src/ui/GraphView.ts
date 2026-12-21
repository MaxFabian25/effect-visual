import * as Html from "effect/ui/html/Html"
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription"
import * as UiSchema from "effect/ui/UiSchema"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"
import { computeBlastRadius, computeGraphLayout } from "../core/graphLayout.js"
import { GraphBlockSchema } from "../schema/blocks.js"
import type { GraphEdge, GraphNode } from "../schema/blocks.js"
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
  narrow: Schema.Boolean,
  activeGroup: Schema.String,
  selectedNodeId: Schema.String,
  zoom: Schema.Finite,
  orientationOverride: OrientationOverrideSchema
})

const GraphMessage = UiSchema.TaggedEnum({
  Resized: { narrow: Schema.Boolean },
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
    narrow: false,
    activeGroup: "",
    selectedNodeId: "",
    zoom: 1,
    orientationOverride: "auto"
  }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(max-width: 743px)", (narrow) =>
      GraphMessage.Resized({ narrow })
    )
  ],
  update: {
    Resized: ($, { narrow }) => $.evolve({ narrow }),
    SelectGroup: ($, { group }) => $.evolve({ activeGroup: group }),
    SelectNode: ($, { nodeId }) =>
      $.evolve({
        selectedNodeId: $.model.selectedNodeId === nodeId ? "" : nodeId
      }),
    ZoomIn: ($) => $.evolve({ zoom: clampZoom($.model.zoom + 0.2) }),
    ZoomOut: ($) => $.evolve({ zoom: clampZoom($.model.zoom - 0.2) }),
    ZoomFit: ($) => $.evolve({ zoom: 1 }),
    CycleOrientation: ($) =>
      $.evolve({
        orientationOverride: nextOrientation($.model.orientationOverride)
      }),
    Reset: ($) =>
      $.evolve({
        activeGroup: "",
        selectedNodeId: "",
        zoom: 1,
        orientationOverride: "auto"
      })
  },
  view: (h, model) => {
    const { block } = h.props
    const containerWidth = Match.value(model.orientationOverride).pipe(
      Match.when("vertical", () => 320),
      Match.when("horizontal", () => 10000),
      Match.when("auto", () => (model.narrow ? 320 : 760)),
      Match.exhaustive
    )
    const layout = computeGraphLayout(block.nodes, block.edges, containerWidth)
    const groups = block.groups ?? []
    const arrow = h.id("arrow")
    const toneArrows = {
      accent: { id: h.id("arrow-accent"), fill: toneColors("accent").stroke },
      ok: { id: h.id("arrow-ok"), fill: toneColors("ok").stroke },
      warn: { id: h.id("arrow-warn"), fill: toneColors("warn").stroke },
      danger: { id: h.id("arrow-danger"), fill: toneColors("danger").stroke }
    } as const

    const nodeMap = new Map<string, GraphNode>()
    const outgoing = new Map<string, Array<GraphEdge>>()
    for (const n of block.nodes) {
      nodeMap.set(n.id, n)
      outgoing.set(n.id, [])
    }
    for (const { edge } of layout.edges) outgoing.get(edge.from)?.push(edge)

    const selectedNode =
      model.selectedNodeId.length > 0
        ? nodeMap.get(model.selectedNodeId)
        : undefined
    const blast =
      selectedNode !== undefined
        ? computeBlastRadius(selectedNode.id, block.edges)
        : undefined

    const rawW = layout.width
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

    const fit = model.zoom === 1 && model.orientationOverride === "auto"
    const alongside =
      layout.orientation === "vertical" && rawW <= 320 && model.zoom === 1
    return h.section
      .class("ev-panel ev-system", alongside && "ev-alongside")
      .children(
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
        h.div
          .class("ev-canvas", fit && "ev-fit")
          .attrs(
            fit
              ? { style: `--ev-diagram-width: ${String(rawW)}px` }
              : { tabindex: "0", role: "region", "aria-label": block.ariaLabel }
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
                h.defs.children(
                  h.marker
                    .attrs({
                      id: arrow,
                      markerWidth: "8",
                      markerHeight: "8",
                      refX: "8",
                      refY: "4",
                      orient: "auto"
                    })
                    .children(
                      h.path.attrs({
                        d: "M0 0L8 4L0 8Z",
                        fill: "var(--ev-fg-muted)"
                      })
                    ),
                  ...Object.values(toneArrows).map((marker) =>
                    h.marker
                      .attrs({
                        id: marker.id,
                        markerWidth: "8",
                        markerHeight: "8",
                        refX: "8",
                        refY: "4",
                        orient: "auto"
                      })
                      .children(
                        h.path.attrs({
                          d: "M0 0L8 4L0 8Z",
                          fill: marker.fill
                        })
                      )
                  )
                ),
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
                    const edgeTone =
                      pe.edge.tone !== undefined && pe.edge.tone !== "default"
                        ? pe.edge.tone
                        : undefined
                    const stroke = highlighted
                      ? toneArrows.accent.fill
                      : edgeTone !== undefined
                        ? toneArrows[edgeTone].fill
                        : "var(--ev-fg-muted)"
                    const markerId = highlighted
                      ? toneArrows.accent.id
                      : edgeTone !== undefined
                        ? toneArrows[edgeTone].id
                        : arrow

                    return h.g
                      .attrs(dimmed ? { opacity: "0.25" } : {})
                      .children(
                        h.path.attrs({
                          d: pe.d,
                          fill: "none",
                          stroke,
                          "marker-end": `url(#${markerId})`,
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
                    const y =
                      layout.orientation === "horizontal" && !pe.isBackEdge
                        ? pe.ly - 39
                        : pe.ly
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
                    return h.g
                      .attrs(dimmed ? { opacity: "0.25" } : {})
                      .children(
                        h.rect.attrs({
                          x: String(
                            pe.lx - estimatePillWidth(pe.edge.label) / 2
                          ),
                          y: String(y - 10),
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
                            y: String(y + 4),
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
        h.dl.class("ev-guide").children(
          ...layout.nodes.map(({ node }) =>
            h.div.children(
              h.dt.children(
                h.button
                  .class("ev-node")
                  .attrs({
                    type: "button",
                    "data-ev-first-read": "",
                    "aria-pressed":
                      model.selectedNodeId === node.id ? "true" : "false",
                    ...(node.ariaLabel !== undefined
                      ? { "aria-label": node.ariaLabel }
                      : {})
                  })
                  .on("click", GraphMessage.SelectNode({ nodeId: node.id }))
                  .children(node.label),
                node.sub !== undefined &&
                  !node.path?.endsWith(node.sub) &&
                  h.span
                    .class("ev-route")
                    .attr("data-ev-first-read", "")
                    .children(node.sub)
              ),
              h.dd.children(
                node.desc !== undefined &&
                  h.p.attr("data-ev-first-read", "").children(node.desc),
                node.path !== undefined &&
                  h.p
                    .class("ev-mono")
                    .attr("data-ev-first-read", "")
                    .children(node.path),
                ...(outgoing.get(node.id) ?? []).map((edge) =>
                  h.p
                    .class("ev-route")
                    .attr("data-ev-first-read", "")
                    .children(
                      `${edge.label ? edge.label + " " : ""}→ ${nodeMap.get(edge.to)?.label ?? edge.to}`
                    )
                ),
                node.id === selectedNode?.id &&
                  blast !== undefined &&
                  h.div
                    .class("ev-badges")
                    .attr("role", "status")
                    .children(
                      h.span
                        .class("ev-badge", "ev-badge-warn")
                        .children(`Upstream: ${String(blast.upstream.size)}`),
                      h.span
                        .class("ev-badge", "ev-badge-ok")
                        .children(
                          `Downstream: ${String(blast.downstream.size)}`
                        )
                    )
              )
            )
          )
        ),
        h.div.class("ev-toolbar").children(
          h.div.class("ev-toolbar-group").children(
            groups.length > 0 &&
              h.button
                .class("ev-chip")
                .attr("type", "button")
                .attr(
                  "aria-pressed",
                  model.activeGroup === "" ? "true" : "false"
                )
                .on("click", GraphMessage.SelectGroup({ group: "" }))
                .children("All"),
            ...groups.map((g) =>
              h.button
                .class("ev-chip")
                .attr("type", "button")
                .attr(
                  "aria-pressed",
                  model.activeGroup === g.id ? "true" : "false"
                )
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
              .children(
                `Layout: ${orientationLabel(model.orientationOverride)}`
              ),
            h.button
              .class("ev-btn")
              .attr("type", "button")
              .disabled(
                model.activeGroup === "" &&
                  model.selectedNodeId === "" &&
                  model.zoom === 1 &&
                  model.orientationOverride === "auto"
              )
              .on("click", GraphMessage.Reset())
              .children("Reset")
          )
        )
      )
  }
})
