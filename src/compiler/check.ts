import { readFile } from "node:fs/promises"
import { join, parse, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { Effect, Option, Schema } from "effect"
import { auditAccessibleNames, auditMarkup } from "effect-ui-extra/a11y"
import { Window } from "happy-dom"
import { illustrate, ModelInputSchema } from "../models/index.js"
import {
  decodeVisualDocumentJsonSync,
  decodeVisualDocumentSync,
  VisualDocumentSchema
} from "../schema/index.js"
import { compileVisualDocument } from "./build.js"
import { checkExplanation } from "./checkExplanation.js"
import { checkFigures } from "./checkFigures.js"
import { checkRetry } from "./checkRetry.js"

const isGlobalElement = (value: unknown): value is globalThis.Element =>
  typeof value === "object" &&
  value !== null &&
  "tagName" in value &&
  "getAttribute" in value &&
  "children" in value

const openStruct = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [
    Schema.Record(Schema.String, Schema.Unknown)
  ])

const MediaResponseSchema = openStruct({
  success: Schema.optional(Schema.Boolean)
})

const EvalPayloadSchema = openStruct({
  width: Schema.optional(Schema.Finite),
  scheme: Schema.optional(Schema.String),
  issues: Schema.optional(Schema.Array(Schema.String)),
  mountedHtml: Schema.optional(Schema.String)
})

const EvalResponseSchema = openStruct({
  data: Schema.optional(
    openStruct({
      result: Schema.optional(EvalPayloadSchema)
    })
  )
})

const ErrorsResponseSchema = openStruct({
  data: Schema.optional(
    openStruct({
      errors: Schema.optional(Schema.Array(Schema.Unknown))
    })
  )
})

const ConsoleMessageSchema = openStruct({
  type: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String)
})

const ConsoleResponseSchema = openStruct({
  data: Schema.optional(
    openStruct({
      messages: Schema.optional(Schema.Array(ConsoleMessageSchema))
    })
  )
})

const decodeJson = <S extends Schema.Top & Schema.Decoder<unknown, never>>(
  schema: S,
  raw: string
): Option.Option<S["Type"]> => {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("{"))
  const candidate = lines.at(-1)
  if (candidate === undefined) return Option.none()
  return Schema.decodeOption(Schema.fromJsonString(schema), {
    onExcessProperty: "error"
  })(candidate)
}

/** The main element of a page that is rendered while compiling. It has no script and no saved spec. */
const EXPLANATION = "main[data-ev-explanation]"
/** What the browser check waits for. */
const READY = `.ev-root[data-ev-mounted="true"], ${EXPLANATION}`

const EXTERNAL_URL_RE = /^(?:https?:\/\/|\/\/)/i
const CSS_EXTERNAL_URL_RE =
  /(?:url\(\s*["']?(?:https?:\/\/|\/\/)|@import\s+(?:url\(\s*)?["'](?:https?:\/\/|\/\/))/i
const GEIST_FONT_RE = /['"]Geist['"]/
const VH_UNIT_RE = /\b\d+(?:\.\d+)?(?:d|l|s)?vh\b/i
const HEIGHT_100_RE = /(?<![\w-])(?:min-|max-)?height\s*:\s*100%/i

const RESOURCE_TAG_ATTRS: ReadonlyArray<
  readonly [selector: string, attrs: ReadonlyArray<string>]
> = [
  ["link[href]", ["href"]],
  ["script[src]", ["src"]],
  ["img[src], img[srcset]", ["src", "srcset"]],
  ["iframe[src]", ["src"]],
  ["video[src], video[poster]", ["src", "poster"]],
  ["audio[src]", ["src"]],
  ["source[src], source[srcset]", ["src", "srcset"]],
  ["embed[src]", ["src"]],
  ["object[data]", ["data"]],
  ["use[href], use[xlink\\:href]", ["href", "xlink:href"]],
  ["image[href], image[xlink\\:href]", ["href", "xlink:href"]]
]

const INTERACTIVE_SEMANTIC_ROLES: ReadonlySet<string> = new Set([
  "button",
  "tab",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "checkbox",
  "radio",
  "switch"
])

const isExternalUrl = (raw: string): boolean => EXTERNAL_URL_RE.test(raw.trim())

const extractSrcsetUrls = (srcset: string): ReadonlyArray<string> =>
  srcset
    .split(",")
    .map((entry) => entry.trim().split(/\s+/)[0] ?? "")
    .filter((url) => url.length > 0)

const stripCssComments = (css: string): string =>
  css.replace(/\/\*[\s\S]*?\*\//g, "")

interface CssRuleBlock {
  readonly selector: string
  readonly body: string
}

const parseTopLevelCssRules = (css: string): ReadonlyArray<CssRuleBlock> => {
  const cleaned = stripCssComments(css)
  const rules: Array<CssRuleBlock> = []
  let i = 0
  const len = cleaned.length

  while (i < len) {
    const braceIdx = cleaned.indexOf("{", i)
    if (braceIdx === -1) break
    // A statement such as `@charset "utf-8";` has no braces, so it stands in front of the next selector.
    const selector = cleaned
      .slice(i, braceIdx)
      .replace(/^(?:\s*@[^;]*;)+/u, "")
      .trim()
    let depth = 1
    let j = braceIdx + 1
    while (j < len && depth > 0) {
      const ch = cleaned[j]
      if (ch === "{") depth++
      else if (ch === "}") depth--
      j++
    }
    const body = cleaned.slice(braceIdx + 1, j - 1).trim()
    if (/^@(?:media|supports|layer|container)\b/u.test(selector)) {
      rules.push(...parseTopLevelCssRules(body))
    } else if (!selector.startsWith("@")) {
      rules.push({ selector, body })
    }
    i = j
  }
  return rules
}

const selectorTargetsHtmlOrBody = (selector: string): boolean =>
  selector
    .split(",")
    .map((s) => s.trim())
    .some((part) => /^(?:html|body)(?:$|[.#:[\s>+~])/i.test(part))

const selectorTargetsT3Body = (selector: string): boolean =>
  selector
    .split(",")
    .map((s) => s.trim())
    .some(
      (part) =>
        /^body(?:$|[.#:[])/i.test(part) &&
        !/data-mode\s*=\s*["']?standalone/i.test(part)
    )

const hasOpaqueBackgroundDecl = (decls: string): boolean => {
  const parts = decls.split(";")
  for (const part of parts) {
    const colon = part.indexOf(":")
    if (colon === -1) continue
    const prop = part.slice(0, colon).trim().toLowerCase()
    if (prop !== "background" && prop !== "background-color") continue
    const val = part
      .slice(colon + 1)
      .replace(/!important/gi, "")
      .trim()
      .toLowerCase()
    if (
      val.length > 0 &&
      val !== "transparent" &&
      val !== "none" &&
      val !== "initial" &&
      val !== "inherit" &&
      val !== "unset"
    ) {
      return true
    }
  }
  return false
}

export const auditRenderedFragmentA11y = (
  fragmentHtml: string
): ReadonlyArray<string> => {
  const issues: Array<string> = []
  const win = new Window()
  try {
    const parser = new win.DOMParser()
    const doc = parser.parseFromString(
      `<!doctype html><html><body>${fragmentHtml}</body></html>`,
      "text/html"
    )
    const svgElements = Array.from(doc.querySelectorAll("svg"))
    for (const svg of svgElements) {
      const ariaHidden = svg.getAttribute("aria-hidden") === "true"
      const role = svg.getAttribute("role")
      const ariaLabel = (svg.getAttribute("aria-label") ?? "").trim()
      if (!ariaHidden && (role !== "img" || ariaLabel.length === 0)) {
        issues.push(
          'Mounted a11y: <svg> must have aria-hidden="true" or both role="img" and a non-empty aria-label.'
        )
      }
    }
    const clickableNonSemantic = Array.from(
      doc.querySelectorAll("div[onclick], span[onclick]")
    )
    for (const el of clickableNonSemantic) {
      const role = (el.getAttribute("role") ?? "").trim().toLowerCase()
      if (!INTERACTIVE_SEMANTIC_ROLES.has(role)) {
        issues.push(
          `Mounted a11y: <${el.tagName.toLowerCase()} onclick> lacks button/tab interactive role semantics.`
        )
      }
    }
    const bodyEl: unknown = doc.body
    if (isGlobalElement(bodyEl)) {
      for (const violation of auditMarkup(bodyEl.innerHTML)) {
        issues.push(`Markup a11y [${violation.rule}]: ${violation.message}`)
      }
      const nameViolations = Effect.runSync(auditAccessibleNames(bodyEl))
      for (const violation of nameViolations) {
        issues.push(
          `Accessible name [${violation.rule}]: ${violation.element}: ${violation.message}`
        )
      }
    }
  } finally {
    win.close()
  }
  return issues
}

const readSource = Schema.decodeUnknownSync(
  Schema.fromJsonString(ModelInputSchema),
  {
    onExcessProperty: "error"
  }
)
const sameDocument = Schema.toEquivalence(VisualDocumentSchema)

const auditPage = (htmlText: string) => {
  const issues: Array<string> = []
  let saved: Parameters<typeof compileVisualDocument> | undefined
  let isExplanation = false
  const win = new Window()

  try {
    const doc = new win.DOMParser().parseFromString(htmlText, "text/html")

    const source = doc.getElementById("ev-model-json")
    if (source || doc.body?.hasAttribute("data-model")) {
      try {
        const authored = readSource(source?.textContent ?? "")
        const generated = illustrate(authored)
        const actual = decodeVisualDocumentJsonSync(
          doc.getElementById("ev-spec-json")?.textContent ?? ""
        )
        const { style, mode } = actual
        saved = [authored, { ...(style && { style }), ...(mode && { mode }) }]
        const expected = decodeVisualDocumentSync({
          ...generated,
          style,
          mode
        })
        if (!sameDocument(actual, expected))
          issues.push(
            `The saved explanation differs from the ${authored.model._tag} model. Recompile the source.`
          )
      } catch (error) {
        issues.push("Cannot verify the saved model: " + String(error))
      }
    }

    isExplanation = doc.querySelector(EXPLANATION) !== null
    if (isExplanation) {
      if (doc.querySelector("script"))
        issues.push("Static check: an explanation page has a <script>.")
      for (const el of Array.from(doc.querySelectorAll("*"))) {
        const handler = el.getAttributeNames().find((name) => /^on/i.test(name))
        if (handler !== undefined)
          issues.push(
            `Static check: an explanation page runs a script from <${el.tagName.toLowerCase()} ${handler}>.`
          )
      }
    }

    const styleElements = Array.from(doc.querySelectorAll("style"))
    const allCss = styleElements.map((el) => el.textContent ?? "").join("\n")

    if (!GEIST_FONT_RE.test(allCss)) {
      issues.push(
        "Static check: missing explicit 'Geist' or \"Geist\" font declaration in <style>."
      )
    }

    if (CSS_EXTERNAL_URL_RE.test(stripCssComments(allCss))) {
      issues.push(
        "Static check: <style> contains an external http(s):// or // URL reference."
      )
    }

    for (const [selector, attrs] of RESOURCE_TAG_ATTRS) {
      const elements = Array.from(doc.querySelectorAll(selector))
      for (const el of elements) {
        for (const attr of attrs) {
          const val = el.getAttribute(attr)
          if (val === null) continue
          const candidates =
            attr === "srcset" ? extractSrcsetUrls(val) : [val.trim()]
          for (const url of candidates) {
            if (isExternalUrl(url)) {
              issues.push(
                `Static check: external resource URL on <${el.tagName.toLowerCase()} ${attr}="${url}">.`
              )
            }
          }
        }
      }
    }

    const inlineStyleEls = Array.from(doc.querySelectorAll("[style]"))
    for (const el of inlineStyleEls) {
      const styleVal = el.getAttribute("style") ?? ""
      if (CSS_EXTERNAL_URL_RE.test(styleVal)) {
        issues.push(
          `Static check: inline style on <${el.tagName.toLowerCase()}> contains an external URL.`
        )
      }
    }

    const modeAttr = doc.body?.getAttribute("data-mode")
    const isT3Mode = modeAttr !== "standalone"

    for (const rule of parseTopLevelCssRules(allCss)) {
      if (selectorTargetsHtmlOrBody(rule.selector)) {
        if (VH_UNIT_RE.test(rule.body)) {
          issues.push(
            `Static check: html/body CSS rule "${rule.selector}" uses viewport height (vh) units.`
          )
        }
        if (HEIGHT_100_RE.test(rule.body)) {
          issues.push(
            `Static check: html/body CSS rule "${rule.selector}" sets height: 100%.`
          )
        }
      }
      if (
        isT3Mode &&
        selectorTargetsT3Body(rule.selector) &&
        hasOpaqueBackgroundDecl(rule.body)
      ) {
        issues.push(
          `Static check: t3 mode body rule "${rule.selector}" sets an opaque background.`
        )
      }
    }

    const bodyInlineStyle = doc.body?.getAttribute("style") ?? ""
    if (isT3Mode && hasOpaqueBackgroundDecl(bodyInlineStyle)) {
      issues.push(
        "Static check: t3 mode <body> inline style sets an opaque background."
      )
    }

    const svgElements = Array.from(doc.querySelectorAll("svg"))
    for (const svg of svgElements) {
      const ariaHidden = svg.getAttribute("aria-hidden") === "true"
      const role = svg.getAttribute("role")
      const ariaLabel = (svg.getAttribute("aria-label") ?? "").trim()
      if (!ariaHidden && (role !== "img" || ariaLabel.length === 0)) {
        issues.push(
          'Static check: <svg> must have aria-hidden="true" or both role="img" and a non-empty aria-label.'
        )
      }
    }

    const clickableNonSemantic = Array.from(
      doc.querySelectorAll("div[onclick], span[onclick]")
    )
    for (const el of clickableNonSemantic) {
      const role = (el.getAttribute("role") ?? "").trim().toLowerCase()
      if (!INTERACTIVE_SEMANTIC_ROLES.has(role)) {
        issues.push(
          `Static check: <${el.tagName.toLowerCase()} onclick> lacks button/tab interactive role semantics.`
        )
      }
    }

    const bodyEl: unknown = doc.body
    if (isGlobalElement(bodyEl)) {
      for (const violation of auditMarkup(bodyEl.innerHTML)) {
        issues.push(`Markup a11y [${violation.rule}]: ${violation.message}`)
      }
      const nameViolations = Effect.runSync(auditAccessibleNames(bodyEl))
      for (const violation of nameViolations) {
        issues.push(
          `Accessible name [${violation.rule}]: ${violation.element}: ${violation.message}`
        )
      }
    }
  } finally {
    win.close()
  }

  return { issues, saved, isExplanation }
}

export const checkStaticHtml = (htmlText: string): ReadonlyArray<string> =>
  auditPage(htmlText).issues

interface SpawnResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

const runAgentBrowser = (
  args: ReadonlyArray<string>
): Effect.Effect<SpawnResult, never> =>
  Effect.tryPromise({
    try: async (signal) => {
      const proc = Bun.spawn(["agent-browser", ...args], {
        // Bun would pass the variables from before scripts/run-folder.ts set its own.
        env: process.env,
        stdout: "pipe",
        stderr: "pipe"
      })
      const onAbort = () => {
        try {
          proc.kill()
        } catch {
          // Process already exited.
        }
      }
      signal.addEventListener("abort", onAbort, { once: true })
      try {
        const [stdout, stderr, exitCode] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
          proc.exited
        ])
        return { exitCode, stdout, stderr }
      } finally {
        signal.removeEventListener("abort", onAbort)
      }
    },
    catch: (error) => (error instanceof Error ? error.message : String(error))
  }).pipe(
    Effect.catch((message) =>
      Effect.succeed({ exitCode: -1, stdout: "", stderr: message })
    )
  )

const BROWSER_AUDIT_SCRIPT = `(async () => {
  const model = JSON.parse(document.getElementById('ev-model-json')?.textContent || 'null')?.model;
  const retry = model?._tag === 'Timeout';
  const inspect = async (policy = 0, selected = -1) => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const issues = [];
  const explanation = document.querySelector('${EXPLANATION}');
  const root = explanation ?? document.querySelector('.ev-root[data-ev-mounted="true"]');
  if (!root) {
    issues.push('missing mounted .ev-root[data-ev-mounted="true"]');
  }

  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    issues.push('horizontal overflow: scrollWidth=' + document.documentElement.scrollWidth + ' > innerWidth=' + window.innerWidth);
  }

  // Expand the viewport vertically for normal document scrolling. Let the browser
  // intersect with nested clips, including transforms and clip-path, in one space.
  const evidenceSelector = 'svg text, svg rect, svg circle, svg path, svg line[stroke-dasharray], svg line[data-zero], .ev-legend-item, .ev-bars-head > span, .ev-bar-row > span, .ev-bar-row line, .ev-scatter-point, .ev-range-reading';
  const plots = Array.from(document.querySelectorAll('.ev-chart-box'));
  const charts = [
    ...plots,
    ...document.querySelectorAll('.ev-analysis')
  ];
  const byChart = charts.map(chart => Array.from(chart.querySelectorAll(evidenceSelector)));
  const hasDirectText = el => Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
  const firstRead = new Set(document.querySelectorAll([
    '.ev-intro > *, .ev-context > *, .ev-title, .ev-panel > .ev-sub, .ev-panel-head .ev-sub',
    '[data-ev-first-read], [data-ev-frame] svg path, [data-ev-frame] svg circle',
    '.ev-system .ev-fit svg, .ev-guide, .ev-compare [data-view="both"] tbody tr > *',
    '.ev-compare [data-view="after"] tbody tr > :not(:nth-child(2))'
  ].join(', ')));
  if (retry) {
    for (const el of document.querySelectorAll('.ev-result dt, .ev-result dd, .ev-result p, .ev-choices button, .ev-chart-readout output, .ev-legend-item, .ev-bars-head > span, .ev-bar-row > span'))
      firstRead.add(el);
  }
  if (explanation) {
    for (const el of [explanation, ...explanation.querySelectorAll('*')]) {
      if (el.localName === 'img' || (hasDirectText(el) && !el.matches('script, style'))) firstRead.add(el);
    }
  }
  for (const part of Array.from(firstRead)) {
    for (const el of part.querySelectorAll('*')) {
      if (hasDirectText(el)) firstRead.add(el);
    }
  }
  const evidence = [...byChart.flat(), ...firstRead, ...document.querySelectorAll('.ev-compare thead th')];
  const geometry = new Map();
  if (evidence.length) {
    await new Promise(resolve => {
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) geometry.set(entry.target, entry);
        observer.disconnect();
        resolve();
      }, { rootMargin: (document.documentElement.scrollHeight + innerHeight) + 'px 0px' });
      for (const el of evidence) observer.observe(el);
    });
  }
  const fits = (el) => {
    const entry = geometry.get(el);
    if (!entry?.isIntersecting) return false;
    const r = entry.boundingClientRect;
    const visible = entry.intersectionRect;
    if (visible.width + 0.5 < r.width || visible.height + 0.5 < r.height) return false;
    const stroke = el.localName === 'line' || el.localName === 'path';
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        (!stroke && (r.width <= 0 || r.height <= 0)) ||
        (el.localName === 'line' && r.width === 0 && r.height === 0) ||
        r.left < -0.5 || r.right > innerWidth + 0.5) return false;
    if (el instanceof HTMLElement && (el.scrollWidth > el.clientWidth + 1 ||
        (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible'))) return false;
    return true;
  };

  const spec = explanation ? { blocks: [] } : JSON.parse(document.getElementById('ev-spec-json')?.textContent || '{}');
  if (explanation) issues.push(...(${checkExplanation.toString()})(explanation));
  for (const el of firstRead) {
    if (fits(el) || (el instanceof HTMLElement && el.localName !== 'img' && !el.textContent.trim())) continue;
    const sample = el.getAttribute('aria-label') || el.getAttribute('alt') || el.textContent.trim() || el.closest('svg')?.getAttribute('aria-label') || el.localName;
    issues.push('First read: clipped or hidden ' + el.localName + ' "' + sample.slice(0, 64) + '"');
  }
  if (spec.context) {
    const { source, date, limits, conclusion } = spec.context;
    for (const [part, selector, text] of [
      ['title', '.ev-intro h1', spec.title],
      ['subtitle', '.ev-intro .ev-sub', spec.subtitle],
      ['conclusion', '.ev-intro .ev-finding', conclusion],
      ['source', '.ev-context p:first-child', 'Source: ' + source + ' · ' + date],
      ['limits', '.ev-context p:last-child', 'Limits: ' + limits]
    ]) {
      if (document.querySelector(selector)?.textContent !== text)
        issues.push('First read: missing or incorrect ' + part);
    }
  }
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 1;
  colorCanvas.height = 1;
  const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true });

  const parseColor = (cssColor) => {
    if (!colorCtx || !cssColor || cssColor === 'none') return [0, 0, 0, 0];
    colorCtx.clearRect(0, 0, 1, 1);
    colorCtx.fillStyle = 'rgba(0, 0, 0, 0)';
    colorCtx.fillStyle = cssColor;
    colorCtx.fillRect(0, 0, 1, 1);
    const d = colorCtx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const showsContent = style => style.content !== 'none' && style.content !== '""' &&
    style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0 &&
    parseFloat(style.fontSize) > 0 && parseColor(style.color)[3] > 0;
  const comparisons = document.querySelectorAll('.ev-compare table');
  for (const [i, block] of spec.blocks.filter(b => b._tag === 'Compare').entries()) {
    const table = comparisons[i];
    const report = what => issues.push('Compare "' + block.title + '": ' + what);
    if (!table || (block.defaultMode !== 'overlay' && table.dataset.view !== 'both')) {
      report('missing comparison');
      continue;
    }
    const labels = [block.beforeLabel ?? 'Before', block.afterLabel ?? 'After', 'Delta'];
    const rows = table.tBodies[0]?.rows;
    const headers = table.tHead?.rows[0]?.cells;
    for (const [index, row] of block.rows.entries()) {
      const cells = rows?.[index]?.cells;
      if (cells?.length !== 4 || cells[0].textContent !== row.label) {
        report('missing row "' + row.label + '"');
        continue;
      }
      if (row.showRelativeChange && !cells[3].querySelector('.ev-sub')?.textContent.trim())
        report('missing relative change for "' + row.label + '"');
      const values = [row.before, row.after];
      for (const [j, label] of labels.entries()) {
        if (j === 0 && table.dataset.view === 'after') continue;
        const cell = cells[j + 1];
        if ((j === 2 || String(values[j]).trim()) && !hasDirectText(cell))
          report('missing value "' + label + '" for "' + row.label + '"');
        const header = headers?.[j + 1];
        if (header?.textContent === label && fits(header) && parseColor(getComputedStyle(header).color)[3] > 0) continue;
        const inline = getComputedStyle(cell, '::before');
        if (cell.dataset.heading !== label || !showsContent(inline))
          report('missing visible heading "' + label + '" for "' + row.label + '"');
      }
    }
  }
  for (const [kind, selector] of [
    ['Stepper', '.ev-read-steps > section'],
    ['Illustration', '.ev-drawing > li'],
    ['Sequence', '.ev-sequence > .ev-message'],
    ['Map', '.ev-map ~ .ev-scene-list > button']
  ]) {
    const items = document.querySelectorAll(selector);
    const steps = spec.blocks.flatMap(b => b._tag === kind ? (b.steps ?? b.places) : []);
    for (const [i, step] of steps.entries()) {
      const el = items[i];
      const name = kind + ' "' + step.label + '"';
      if (!el) {
        issues.push(name + ': missing step');
        continue;
      }
      const parts = [step.label, step.summary, step.detail, step.callout?.title, step.callout?.text, ...(step.contents ?? [])];
      for (const part of parts) {
        if (part && !el.textContent.includes(part)) issues.push(name + ': missing "' + part.slice(0, 64) + '"');
      }
      if (step.code && el.querySelector('code')?.textContent !== step.code)
        issues.push(name + ': missing code "' + step.code.slice(0, 64) + '"');
    }
  }
  const figures = (spec.blocks || []).filter(b => b._tag === 'Figure');
  issues.push(...(${checkFigures.toString()})(figures, showsContent, color => parseColor(color)[3] > 0));
  if (retry) issues.push(...(${checkRetry.toString()})(model, spec.blocks.find(b => b._tag === 'Playground'), policy, selected, color => parseColor(color)[3] > 0));
  const expected = (spec.blocks || []).flatMap(b =>
    b._tag === 'Chart' ? [b] : b._tag === 'Playground' && b.chart ? [b.chart] : []
  );
  for (const [i, block] of expected.entries()) {
    const chart = plots[i];
    const report = (what) => issues.push('Chart "' + block.ariaLabel + '": ' + what);
    if (!chart) {
      report('missing chart');
      continue;
    }
    const rows = chart.querySelectorAll('.ev-bar-row, svg g[data-category], svg g[tabindex]');
    const horizontal = chart.querySelector('.ev-bars');
    const grouped = ['bar', 'grouped', 'stacked', 'waterfall'].includes(block.chartType);
    const points = ['line', 'area', 'sparkline'].includes(block.chartType);
    const series = block.chartType === 'waterfall' ? block.series.slice(0, 1) : block.series;
    const directLabels = ['bar', 'grouped'].includes(block.chartType) &&
      block.categories.length <= 8 && series.length <= 2 && chart.querySelector('g[data-category]');
    if (horizontal && series.length <= 2) {
      const headings = horizontal.querySelectorAll('.ev-bars-head > span');
      for (const [j, s] of series.entries()) {
        if (headings[j]?.textContent !== s.name) report('missing series "' + s.name + '"');
      }
    }
    if (!horizontal && !grouped && !points) continue;
    const options = chart.querySelectorAll('select option:not([value="-1"])');
    const table = chart.parentElement.querySelectorAll('.ev-table tbody tr');
    const positions = new Map();
    for (const [idx, label] of block.categories.entries()) {
      const row = rows[idx];
      const text = points ? options[idx] : horizontal
        ? row?.querySelector('.ev-category') : row?.querySelector(':scope > text:last-child');
      if (text?.textContent !== label) {
        report('missing category "' + label + '" at position ' + (idx + 1));
        continue;
      }
      if (points) {
        const tick = chart.querySelector('svg > text[data-index="' + idx + '"]');
        if (table[idx]?.querySelector('th')?.textContent !== label || (tick && tick.textContent !== label))
          report('inconsistent category "' + label + '"');
        for (const [j, s] of series.entries()) {
          const point = chart.querySelector('circle[data-index="' + idx + '"][data-series="' + j + '"]');
          if (s.values[idx] == null) {
            if (point) report('unexpected point for missing "' + label + '" in "' + s.name + '"');
          } else if (point?.dataset.category !== label) report('missing data point for "' + label + '" in "' + s.name + '"');
          else positions.set(idx, Number(point.getAttribute('cx')));
        }
        continue;
      }
      const cells = table[idx]?.querySelectorAll('td');
      if (horizontal) {
        const measures = row.querySelectorAll('.ev-measure');
        const lanes = row.querySelectorAll('svg');
        if (series.length === 1 && block.referenceLine && measures.length < 2)
          report('missing difference for "' + label + '"');
        for (const [j, s] of series.entries()) {
          if (!measures[j] || measures[j].textContent !== cells?.[j]?.textContent)
            report('missing or inconsistent value for "' + label + '" in "' + s.name + '"');
          const value = typeof s.values[idx] === 'string' ? Number(cells?.[j]?.dataset.value) : s.values[idx];
          if (!lanes[j] || (value != null && value !== 0 && !lanes[j].querySelector('rect')))
            report('missing mark for "' + label + '" in "' + s.name + '"');
          if (value == null && lanes[j]?.querySelector('rect')) report('mark for missing "' + label + '"');
          if (block.referenceLine && !lanes[j]?.querySelector('.ev-target'))
            report('missing reference for "' + label + '" in "' + s.name + '"');
        }
      } else {
        if (row.querySelectorAll('rect, line[data-zero]').length !== series.filter(s => s.values[idx] != null).length)
          report('missing mark for "' + label + '"');
        if (directLabels) {
          const labels = row.querySelectorAll(':scope > g > text');
          let k = 0;
          for (const [j, s] of series.entries()) {
            if (s.values[idx] == null) continue;
            if (!labels[k] || labels[k].textContent !== cells?.[j]?.textContent)
              report('missing or inconsistent value for "' + label + '" in "' + s.name + '"');
            k++;
          }
        }
      }
    }
    if (block.xScale === 'time' && positions.size >= 2) {
      const samples = Array.from(positions, ([idx, x]) => ({ time: Date.parse(block.categories[idx]), x }));
      const first = samples[0];
      const last = samples.at(-1);
      const slope = (last.x - first.x) / (last.time - first.time);
      if (!(slope > 0) || samples.some(({ time, x }) => Math.abs(x - first.x - slope * (time - first.time)) > 0.5))
        report('horizontal spacing does not match elapsed time');
    }
  }
  for (const [index, chart] of charts.entries()) {
    const clipped = byChart[index].filter((el) => !fits(el));
    if (clipped.length) {
      const name = chart.getAttribute('aria-label') || chart.querySelector('.ev-bars, svg')?.getAttribute('aria-label') || 'unnamed chart';
      const samples = clipped.slice(0, 9).map((el) => {
        const label = el.textContent.trim() || el.closest('[data-category]')?.getAttribute('data-category') || el.closest('g[tabindex]')?.lastElementChild?.textContent;
        return el.localName + (label ? ' "' + label.slice(0, 48) + '"' : '');
      });
      issues.push('Chart "' + name + '": clipped or hidden evidence (' + clipped.length + '): ' + samples.join(', '));
    }
  }
  for (const chart of [...charts, ...document.querySelectorAll('[data-ev-frame]')]) {
    const labels = Array.from(chart.querySelectorAll('svg text'), el => ({
      text: el.textContent.trim(), box: el.getBoundingClientRect()
    })).sort((a, b) => a.box.left - b.box.left);
    collisions: for (let i = 0; i < labels.length; i++) {
      const a = labels[i];
      for (let j = i + 1; j < labels.length; j++) {
        const b = labels[j];
        if (b.box.left >= a.box.right - 1) break;
        if (b.box.top < a.box.bottom - 1 && a.box.top < b.box.bottom - 1) {
          const name = chart.getAttribute('aria-label') || chart.querySelector('.ev-bars, svg')?.getAttribute('aria-label');
          const kind = chart.hasAttribute('data-ev-frame') ? 'Figure' : 'Chart';
          issues.push(kind + ' "' + name + '": overlapping labels "' + a.text + '" and "' + b.text + '"');
          break collisions;
        }
      }
    }
  }

  const codeBlocks = Array.from(document.querySelectorAll('.ev-code code'));
  if (codeBlocks.some(el => !/^["']?Geist Mono["']?(,|$)/.test(getComputedStyle(el).fontFamily))) {
    issues.push('Code should use Geist Mono.');
  }

  const probeCanvas = document.createElement('canvas');
  const probeCtx = probeCanvas.getContext('2d');
  if (probeCtx) {
    const sample = 'mmmmmmmmmmlli0123456789@#%&WMQ';
    probeCtx.font = '72px monospace';
    const baseMono = probeCtx.measureText(sample).width;
    probeCtx.font = '72px sans-serif';
    const baseSans = probeCtx.measureText(sample).width;
    probeCtx.font = '72px "Geist", monospace';
    const testMono = probeCtx.measureText(sample).width;
    probeCtx.font = '72px "Geist", sans-serif';
    const testSans = probeCtx.measureText(sample).width;
    if (Math.abs(testMono - baseMono) <= 0.5 && Math.abs(testSans - baseSans) <= 0.5) {
      issues.push('Geist font did not render distinct glyphs (canvas metric check matched fallback)');
    }
  }

  const composite = (fg, bg) => {
    const a = fg[3] + bg[3] * (1 - fg[3]);
    if (a === 0) return [0, 0, 0, 0];
    return [
      (fg[0] * fg[3] + bg[0] * bg[3] * (1 - fg[3])) / a,
      (fg[1] * fg[3] + bg[1] * bg[3] * (1 - fg[3])) / a,
      (fg[2] * fg[3] + bg[2] * bg[3] * (1 - fg[3])) / a,
      a
    ];
  };

  const relLum = (rgb) => {
    const toLin = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLin(rgb[0]) + 0.7152 * toLin(rgb[1]) + 0.0722 * toLin(rgb[2]);
  };

  const contrastRatio = (c1, c2) => {
    const l1 = relLum(c1);
    const l2 = relLum(c2);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  };

  const isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const pageBase = isDark ? [18, 18, 22, 1] : [255, 255, 255, 1];

  const effectiveBg = (el) => {
    const stack = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      const bg = parseColor(cs.backgroundColor);
      if (bg[3] > 0) stack.push(bg);
      cur = cur.parentElement;
    }
    let acc = pageBase;
    for (let i = stack.length - 1; i >= 0; i--) {
      acc = composite(stack[i], acc);
    }
    return acc;
  };

  const isVisible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number.parseFloat(cs.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const isDisabled = (el) => {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.hasAttribute('disabled') || cur.getAttribute('aria-disabled') === 'true') return true;
      cur = cur.parentElement;
    }
    return false;
  };

  let smallFontCount = 0;
  let lowContrastCount = 0;
  const smallSamples = [];
  const contrastSamples = [];

  const elements = Array.from(document.querySelectorAll('body *'));
  for (const el of elements) {
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    const isSvgText = tag === 'text' || tag === 'tspan';
    if (!hasDirectText(el)) continue;

    const cs = getComputedStyle(el);
    let fontSize = Number.parseFloat(cs.fontSize);
    if (isSvgText && typeof el.getScreenCTM === 'function') {
      const ctm = el.getScreenCTM();
      if (ctm) fontSize *= Math.hypot(ctm.a, ctm.b);
    }
    if (Number.isFinite(fontSize) && fontSize < 11.9) {
      smallFontCount++;
      if (smallSamples.length < 3) {
        smallSamples.push(tag + '(' + fontSize.toFixed(1) + 'px:"' + (el.textContent || '').trim().slice(0, 24) + '")');
      }
    }

    if (isDisabled(el)) continue;
    const fgRaw = isSvgText ? parseColor(cs.fill) : parseColor(cs.color);
    if (fgRaw[3] === 0) {
      if (firstRead.has(el)) issues.push('First read: transparent text "' + el.textContent.trim().slice(0, 64) + '"');
      continue;
    }
    const bg = effectiveBg(el);
    const fg = composite(fgRaw, bg);
    const ratio = contrastRatio(fg, bg);
    const weight = Number.parseInt(cs.fontWeight, 10) || 400;
    const isLarge = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
    const minRatio = isLarge ? 3.0 : 4.5;
    if (ratio < minRatio) {
      lowContrastCount++;
      if (contrastSamples.length < 3) {
        contrastSamples.push(tag + '(' + ratio.toFixed(2) + ':1<min ' + minRatio + ':"' + (el.textContent || '').trim().slice(0, 24) + '")');
      }
    }
  }

  if (smallFontCount > 0) {
    issues.push('text < 12px (' + smallFontCount + '): ' + smallSamples.join(', '));
  }
  if (lowContrastCount > 0) {
    issues.push('WCAG contrast failure (' + lowContrastCount + '): ' + contrastSamples.join(', '));
  }

  return { width: innerWidth, scheme: isDark ? 'dark' : 'light', issues, mountedHtml: root ? root.outerHTML : '' };
  };
  const start = await inspect();
  const checkChange = async (policy, selected) => {
    const trial = await inspect(policy, selected);
    for (const issue of trial.issues) {
      const after = 'After interaction: ' + issue;
      if (!start.issues.includes(issue) && !start.issues.includes(after)) start.issues.push(after);
    }
  };
  if (retry) {
    for (const policy of [0, 1, 2]) {
      if (policy !== 0) {
        document.querySelectorAll('.ev-choices [role=radio]')[policy]?.click();
        await checkChange(policy, -1);
      }
      for (const [button, selected] of [[0, 0], [1, 1], [1, -1]]) {
        document.querySelectorAll('.ev-bar-row')[button]?.click();
        await checkChange(policy, selected);
      }
    }
    return start;
  }
  let changed = false;
  for (const panel of document.querySelectorAll('.ev-panel')) {
    const button = panel.querySelector('.ev-choices [role=radio][aria-checked=false], .ev-controls .ev-toggle, .ev-design[aria-pressed=false], .ev-analysis button[aria-pressed=false]');
    const input = panel.querySelector('.ev-controls input[type=range]');
    const select = panel.querySelector('.ev-controls select, .ev-chart-readout select');
    if (button) button.click();
    else if (input) {
      input.value = input.value === input.max ? input.min : input.max;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (select && select.options.length > 1) {
      select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    } else continue;
    changed = true;
  }
  if (changed) await checkChange();
  return start;
})()`

/** `--shots` saves these widths. */
const SAVED_WIDTHS: ReadonlyArray<number> = [390, 728]

/** Opens the page at each width in both colour schemes. With `shots`, it saves each view and a PDF in that existing folder. */
export const checkBrowserHtml = (
  htmlPath: string,
  {
    shots,
    viewports = SAVED_WIDTHS
  }: {
    readonly shots?: string | undefined
    readonly viewports?: ReadonlyArray<number>
  } = {}
): Effect.Effect<ReadonlyArray<string>, never> => {
  const sessionId = `ev-check-${crypto.randomUUID().slice(0, 8)}`
  const fileUrl = pathToFileURL(resolve(htmlPath)).href
  const save = Effect.fnUntraced(function* (
    folder: string,
    name: string,
    ...command: ReadonlyArray<string>
  ) {
    const file = join(resolve(folder), `${parse(htmlPath).name}-${name}`)
    const saved = yield* runAgentBrowser([
      "--session",
      sessionId,
      ...command,
      file
    ])
    return saved.exitCode === 0
      ? []
      : [`Failed to save ${file}: ${saved.stderr || saved.stdout}`]
  })

  const runCheck = Effect.gen(function* () {
    const issues: Array<string> = []

    const openRes = yield* runAgentBrowser([
      "--session",
      sessionId,
      "--json",
      "open",
      fileUrl
    ])
    if (openRes.exitCode !== 0) {
      issues.push(
        `Browser check: failed to open ${fileUrl}: ${openRes.stderr || openRes.stdout}`
      )
      return issues
    }

    const schemes = ["light", "dark"] as const

    for (const scheme of schemes) {
      const mediaRes = yield* runAgentBrowser([
        "--session",
        sessionId,
        "--json",
        "set",
        "media",
        scheme
      ])
      const mediaParsed = decodeJson(MediaResponseSchema, mediaRes.stdout)
      const mediaOk =
        mediaRes.exitCode === 0 &&
        Option.isSome(mediaParsed) &&
        mediaParsed.value.success === true
      if (!mediaOk) {
        issues.push(
          `Browser check [${scheme}]: set media failed (exit=${String(mediaRes.exitCode)}).`
        )
        continue
      }

      for (const viewportWidth of viewports) {
        const vpRes = yield* runAgentBrowser([
          "--session",
          sessionId,
          "--json",
          "set",
          "viewport",
          String(viewportWidth),
          "900"
        ])
        if (vpRes.exitCode !== 0) {
          issues.push(
            `Browser check [${scheme}@${String(viewportWidth)}px]: set viewport failed: ${vpRes.stderr || vpRes.stdout}`
          )
          continue
        }

        const reload = yield* runAgentBrowser([
          "--session",
          sessionId,
          "reload"
        ])
        const ready =
          reload.exitCode === 0
            ? yield* runAgentBrowser([
                "--session",
                sessionId,
                "wait",
                READY,
                "--timeout",
                "5000"
              ])
            : reload
        if (ready.exitCode !== 0) {
          issues.push(
            `Browser check [${scheme}@${String(viewportWidth)}px]: load failed: ${ready.stderr || ready.stdout}`
          )
          continue
        }

        // The audit presses controls, so the picture comes first.
        if (shots !== undefined && SAVED_WIDTHS.includes(viewportWidth)) {
          yield* runAgentBrowser([
            "--session",
            sessionId,
            "eval",
            "document.fonts.ready.then(() => true)"
          ])
          issues.push(
            ...(yield* save(
              shots,
              `${String(viewportWidth)}-${scheme}.png`,
              "screenshot",
              "--full"
            ))
          )
          if (scheme === "light" && viewportWidth === 728)
            issues.push(...(yield* save(shots, "print.pdf", "pdf")))
        }

        const evalRes = yield* runAgentBrowser([
          "--session",
          sessionId,
          "--json",
          "eval",
          BROWSER_AUDIT_SCRIPT
        ])
        if (evalRes.exitCode !== 0) {
          issues.push(
            `Browser check [${scheme}@${String(viewportWidth)}px]: eval failed: ${evalRes.stderr || evalRes.stdout}`
          )
          continue
        }
        const evalParsed = decodeJson(EvalResponseSchema, evalRes.stdout)
        const payload = Option.isSome(evalParsed)
          ? evalParsed.value.data?.result
          : undefined
        if (payload === undefined) {
          issues.push(
            `Browser check [${scheme}@${String(viewportWidth)}px]: empty or invalid audit payload.`
          )
          continue
        }
        if (payload.width !== viewportWidth) {
          issues.push(
            `Browser check [${scheme}@${String(viewportWidth)}px]: measured width ${String(payload.width)}px.`
          )
        }
        if (payload.scheme !== scheme) {
          issues.push(
            `Browser check [${scheme}@${String(viewportWidth)}px]: expected ${scheme} color scheme, got ${String(payload.scheme)}.`
          )
        }
        if (payload.issues !== undefined) {
          for (const item of payload.issues) {
            issues.push(
              `Browser check [${scheme}@${String(viewportWidth)}px]: ${item}`
            )
          }
        }
        if (
          scheme === "light" &&
          viewportWidth === 728 &&
          payload.mountedHtml !== undefined &&
          payload.mountedHtml.length > 0
        ) {
          for (const item of auditRenderedFragmentA11y(payload.mountedHtml)) {
            issues.push(`Browser mounted a11y: ${item}`)
          }
        }
      }
    }

    const errorsRes = yield* runAgentBrowser([
      "--session",
      sessionId,
      "--json",
      "errors"
    ])
    const errParsed = decodeJson(ErrorsResponseSchema, errorsRes.stdout)
    const pageErrors =
      errorsRes.exitCode === 0 && Option.isSome(errParsed)
        ? errParsed.value.data?.errors
        : undefined
    if (pageErrors === undefined) {
      issues.push(
        `Browser check: could not read the page's uncaught errors: ${errorsRes.stderr || errorsRes.stdout}`
      )
    } else {
      for (const err of pageErrors) {
        issues.push(`Browser uncaught error: ${JSON.stringify(err)}`)
      }
    }

    const consoleRes = yield* runAgentBrowser([
      "--session",
      sessionId,
      "--json",
      "console"
    ])
    const conParsed = decodeJson(ConsoleResponseSchema, consoleRes.stdout)
    const messages =
      consoleRes.exitCode === 0 && Option.isSome(conParsed)
        ? conParsed.value.data?.messages
        : undefined
    if (messages === undefined) {
      issues.push(
        `Browser check: could not read the page's console: ${consoleRes.stderr || consoleRes.stdout}`
      )
    } else {
      for (const entry of messages) {
        if (entry.type === "error") {
          issues.push(
            `Browser console error: ${entry.text ?? JSON.stringify(entry)}`
          )
        }
      }
    }

    return issues
  })

  return runCheck.pipe(
    Effect.ensuring(
      runAgentBrowser(["--session", sessionId, "close"]).pipe(Effect.asVoid)
    )
  )
}

/**
 * Builds the page again from its saved model and compares every byte. The browser check can only sample a page, and a
 * stylesheet or script added later can contradict the model in ways that no list of samples covers. Both pages are
 * compared as a file stores them, because UTF-8 replaces half a surrogate pair.
 */
const checkModelPage = Effect.fnUntraced(
  function* (html: string, saved: Parameters<typeof compileVisualDocument>) {
    const rebuilt = yield* compileVisualDocument(...saved)
    return Buffer.from(rebuilt.html).toString() === html
      ? []
      : [
          "The page differs from what this compiler builds from its saved model. Recompile the source."
        ]
  },
  Effect.catch((error) =>
    Effect.succeed([
      `Cannot rebuild the page from its saved model: ${error.message}`
    ])
  )
)

export const checkHtmlFile = (
  htmlPath: string,
  options?: { readonly browser?: boolean; readonly shots?: string }
): Effect.Effect<ReadonlyArray<string>, never> =>
  Effect.gen(function* () {
    const readResult = yield* Effect.tryPromise({
      try: (signal) => readFile(htmlPath, { encoding: "utf8", signal }),
      catch: (error) => (error instanceof Error ? error.message : String(error))
    }).pipe(
      Effect.map((text) => ({ ok: true as const, text })),
      Effect.catch((error) => Effect.succeed({ ok: false as const, error }))
    )

    if (!readResult.ok) {
      return [`Failed to read ${htmlPath}: ${readResult.error}`]
    }

    const { issues, saved, isExplanation } = auditPage(readResult.text)
    const staticIssues = saved
      ? [...issues, ...(yield* checkModelPage(readResult.text, saved))]
      : issues
    if (options?.browser !== true && options?.shots === undefined) {
      return staticIssues
    }

    const browserIssues = yield* checkBrowserHtml(htmlPath, {
      shots: options.shots,
      // The labels of an explanation are placed for a phone of 360 px.
      ...(isExplanation ? { viewports: [360, ...SAVED_WIDTHS] } : {})
    })
    return [...staticIssues, ...browserIssues]
  })
