import * as BrowserHost from "effect/ui/html/BrowserHost"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { decodeVisualDocumentJsonSync } from "../schema/index.js"
import { VisualApp } from "../ui/App.js"

const mountVisualApp = (): void => {
  const specEl = document.getElementById("ev-spec-json")
  const target = document.getElementById("ev-app")
  if (specEl === null || target === null) return

  const doc = decodeVisualDocumentJsonSync(specEl.textContent ?? "")
  Effect.runFork(Layer.launch(BrowserHost.mount(VisualApp, { doc }, target)))
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountVisualApp, { once: true })
} else {
  mountVisualApp()
}
