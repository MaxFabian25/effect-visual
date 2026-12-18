import * as Html from "effect/ui/html/Html"
import { Collapsible } from "effect/ui/kit"
import * as UiSchema from "effect/ui/UiSchema"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"
import { VisualDocumentSchema } from "../schema/index.js"
import type { VisualBlock } from "../schema/blocks.js"
import { ThemeStyleSchema } from "../schema/common.js"
import type { ThemeStyle } from "../schema/common.js"
import { ChartView } from "./ChartView.js"
import { renderRates } from "./RatesView.js"
import { ScatterView } from "./ScatterView.js"
import { RequestsView } from "./RequestsView.js"
import { ConnectedView } from "./ConnectedView.js"
import { LinkedView } from "./LinkedView.js"
import { renderFigure } from "./FigureView.js"
import { IllustrationView } from "./IllustrationView.js"
import { FlowView } from "./FlowView.js"
import { MapView } from "./MapView.js"
import { SimulationView } from "./SimulationView.js"
import { VariantsView } from "./VariantsView.js"
import { CompareView } from "./CompareView.js"
import { FsmView } from "./FsmView.js"
import { GraphView } from "./GraphView.js"
import { renderPanelBlock } from "./PanelView.js"
import { PlaygroundView } from "./PlaygroundView.js"
import { PrWorkbenchView } from "./PrWorkbenchView.js"
import { SequenceView } from "./SequenceView.js"
import { StepperView } from "./StepperView.js"

const ColorSchemeSchema = Schema.Literals(["auto", "light", "dark"])
type ColorScheme = typeof ColorSchemeSchema.Type

const VisualAppPropsSchema = Schema.Struct({
  doc: VisualDocumentSchema
})

const VisualAppModelSchema = Schema.Struct({
  appearance: Schema.Boolean,
  style: ThemeStyleSchema,
  colorScheme: ColorSchemeSchema
})

const VisualAppMessage = UiSchema.TaggedEnum({
  ToggledAppearance: { open: Schema.Boolean },
  SetStyle: { style: ThemeStyleSchema },
  SetColorScheme: { colorScheme: ColorSchemeSchema }
})

const renderBlock = (
  h: Html.H<typeof VisualAppMessage.Type>,
  block: VisualBlock,
  index: number
) => {
  const key = String(index)
  return Match.value(block).pipe(
    Match.tagsExhaustive({
      Graph: (b) => GraphView(h, { key, props: { block: b } }),
      Sequence: (b) => SequenceView(h, { key, props: { block: b } }),
      Fsm: (b) => FsmView(h, { key, props: { block: b } }),
      Chart: (b) => ChartView(h, { key, props: { block: b } }),
      Rates: (b) => renderRates(h, b),
      Scatter: (b) => ScatterView(h, { key, props: { block: b } }),
      Requests: (b) => RequestsView(h, { key, props: { block: b } }),
      Connected: (b) => ConnectedView(h, { key, props: { block: b } }),
      Linked: (b) => LinkedView(h, { key, props: { block: b } }),
      Figure: (b) => !import.meta.env.EV_OMIT_FIGURE && renderFigure(h, b),
      Illustration: (b) =>
        !import.meta.env.EV_OMIT_SCENES &&
        IllustrationView(h, { key, props: { block: b } }),
      Flow: (b) =>
        !import.meta.env.EV_OMIT_SCENES &&
        FlowView(h, { key, props: { block: b } }),
      Map: (b) =>
        !import.meta.env.EV_OMIT_SCENES &&
        MapView(h, { key, props: { block: b } }),
      Simulation: (b) =>
        !import.meta.env.EV_OMIT_SCENES &&
        SimulationView(h, { key, props: { block: b } }),
      Variants: (b) => VariantsView(h, { key, props: { block: b } }),
      Playground: (b) => PlaygroundView(h, { key, props: { block: b } }),
      Compare: (b) => CompareView(h, { key, props: { block: b } }),
      Stepper: (b) => StepperView(h, { key, props: { block: b } }),
      Panel: (b) => renderPanelBlock(h, b),
      PrWorkbench: (b) =>
        !import.meta.env.EV_OMIT_WORKBENCH &&
        PrWorkbenchView(h, { key, props: { block: b } })
    })
  )
}

const COLOR_SCHEMES: ReadonlyArray<{
  readonly id: ColorScheme
  readonly label: string
}> = [
  { id: "light", label: "Light" },
  { id: "auto", label: "Auto" },
  { id: "dark", label: "Dark" }
]

const STYLE_PRESETS: ReadonlyArray<{
  readonly id: ThemeStyle
  readonly label: string
}> = [
  { id: "nova", label: "Nova" },
  { id: "vega", label: "Vega" },
  { id: "maia", label: "Maia" }
]

const VisualAppDef = Html.component({
  name: "VisualApp",
  props: VisualAppPropsSchema,
  model: VisualAppModelSchema,
  message: VisualAppMessage
})

export const VisualApp = VisualAppDef.make({
  init: ($) => ({
    appearance: false,
    style: $.props.doc.style ?? "nova",
    colorScheme: "auto"
  }),
  update: {
    ToggledAppearance: ($, { open }) => $.evolve({ appearance: open }),
    SetStyle: ($, { style }) => $.evolve({ style }),
    SetColorScheme: ($, { colorScheme }) => $.evolve({ colorScheme })
  },
  view: (h, model) => {
    const { doc } = h.props
    const isStandalone = doc.mode === "standalone"
    const { context } = doc

    return h.div
      .class("ev-root")
      .attrs({
        "data-style": model.style,
        "data-ev-mounted": "true",
        ...(model.colorScheme !== "auto"
          ? {
              "data-color-scheme": model.colorScheme,
              style: `color-scheme: ${model.colorScheme}`
            }
          : {})
      })
      .children(
        (isStandalone || context !== undefined) &&
          h.header
            .class("ev-intro")
            .children(
              h.h1.class("ev-title").children(doc.title),
              context !== undefined &&
                h.p.class("ev-finding").children(context.conclusion),
              doc.subtitle !== undefined &&
                h.p.class("ev-sub").children(doc.subtitle)
            ),
        ...doc.blocks.map((block, index) => renderBlock(h, block, index)),
        context !== undefined &&
          h.footer
            .class("ev-context")
            .children(
              h.p
                .class("ev-sub")
                .children(`Source: ${context.source} · ${context.date}`),
              h.p.class("ev-sub").children(`Limits: ${context.limits}`)
            ),
        isStandalone &&
          Collapsible(h, {
            props: { open: model.appearance },
            onEmit: {
              Toggled: ({ open }) =>
                VisualAppMessage.ToggledAppearance({ open }),
              Settled: () => undefined
            },
            view: (c) =>
              c.root(h.div.class("ev-appearance")).children(
                c.trigger(h.button.class("ev-action")).children("Appearance"),
                c.panel(h.div.class("ev-standalone-bar"))?.children(
                  h.div
                    .class("ev-seg")
                    .attrs({ role: "group", "aria-label": "Colour scheme" })
                    .children(
                      ...COLOR_SCHEMES.map((scheme) =>
                        h.button
                          .class("ev-btn")
                          .attr("type", "button")
                          .attr(
                            "aria-pressed",
                            model.colorScheme === scheme.id ? "true" : "false"
                          )
                          .on(
                            "click",
                            VisualAppMessage.SetColorScheme({
                              colorScheme: scheme.id
                            })
                          )
                          .children(scheme.label)
                      )
                    ),
                  h.div
                    .class("ev-seg")
                    .attrs({ role: "group", "aria-label": "Palette" })
                    .children(
                      ...STYLE_PRESETS.map((preset) =>
                        h.button
                          .class("ev-btn")
                          .attr("type", "button")
                          .attr(
                            "aria-pressed",
                            model.style === preset.id ? "true" : "false"
                          )
                          .on(
                            "click",
                            VisualAppMessage.SetStyle({ style: preset.id })
                          )
                          .children(preset.label)
                      )
                    )
                )
              )
          })
      )
  }
})
