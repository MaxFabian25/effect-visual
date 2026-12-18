import { Predicate } from "effect"
import { springLinearEasing } from "effect-ui-extra/motion"
import { VISUAL_PRESETS } from "effect-ui-extra/presets"
import { auditThemeContrast, themeContrastPairs } from "effect-ui-extra/theme"
import type { ContrastFailure } from "effect-ui-extra/theme"
import type { ThemeStyle } from "../schema/common.js"
import type { VisualBlock } from "../schema/blocks.js"
import { analysisStyles } from "./analysis.js"
import { figureStyles } from "./figure.js"
import { readingStyles } from "./reading.js"
import { sceneStyles } from "./scenes.js"

const STYLES: ReadonlyArray<ThemeStyle> = ["nova", "vega", "maia"]

interface StyleExtras {
  readonly headingWeight: number
  readonly headingTrack: string
  readonly lightRaised: string
  readonly lightCodeBg: string
  readonly darkRaised: string
  readonly darkCodeBg: string
  readonly accentTintLight: string
  readonly accentTintDark: string
  readonly accentTextLight: string
  readonly accentTextDark: string
  readonly successLight: string
  readonly successDark: string
  readonly successTintLight: string
  readonly successTintDark: string
  readonly warnLight: string
  readonly warnDark: string
  readonly warnTintLight: string
  readonly warnTintDark: string
  readonly dangerTintLight: string
  readonly dangerTintDark: string
  readonly movedLight: string
  readonly movedDark: string
  readonly movedTintLight: string
  readonly movedTintDark: string
}

const STYLE_EXTRAS: Record<ThemeStyle, StyleExtras> = {
  nova: {
    headingWeight: 600,
    headingTrack: "-0.02em",
    lightRaised: "oklch(0.945 0.006 260)",
    lightCodeBg: "oklch(0.96 0.005 260)",
    darkRaised: "oklch(0.225 0.013 260)",
    darkCodeBg: "oklch(0.145 0.009 260)",
    accentTintLight: "oklch(0.93 0.032 260)",
    accentTintDark: "oklch(0.26 0.045 258)",
    accentTextLight: "oklch(0.40 0.15 260)",
    accentTextDark: "oklch(0.82 0.11 258)",
    successLight: "oklch(0.45 0.14 155)",
    successDark: "oklch(0.74 0.14 158)",
    successTintLight: "oklch(0.94 0.035 155)",
    successTintDark: "oklch(0.23 0.045 158)",
    warnLight: "oklch(0.50 0.14 68)",
    warnDark: "oklch(0.80 0.14 75)",
    warnTintLight: "oklch(0.95 0.04 75)",
    warnTintDark: "oklch(0.25 0.045 70)",
    dangerTintLight: "oklch(0.94 0.035 25)",
    dangerTintDark: "oklch(0.24 0.05 24)",
    movedLight: "oklch(0.48 0.15 300)",
    movedDark: "oklch(0.76 0.14 300)",
    movedTintLight: "oklch(0.94 0.03 300)",
    movedTintDark: "oklch(0.24 0.045 300)"
  },
  vega: {
    headingWeight: 500,
    headingTrack: "-0.025em",
    lightRaised: "oklch(0.94 0.004 250)",
    lightCodeBg: "oklch(0.96 0.002 250)",
    darkRaised: "oklch(0.215 0.006 250)",
    darkCodeBg: "oklch(0.14 0.004 250)",
    accentTintLight: "oklch(0.92 0.006 250)",
    accentTintDark: "oklch(0.26 0.008 250)",
    accentTextLight: "oklch(0.20 0.008 250)",
    accentTextDark: "oklch(0.95 0.004 250)",
    successLight: "oklch(0.45 0.13 155)",
    successDark: "oklch(0.74 0.12 158)",
    successTintLight: "oklch(0.94 0.025 155)",
    successTintDark: "oklch(0.22 0.035 158)",
    warnLight: "oklch(0.50 0.13 70)",
    warnDark: "oklch(0.80 0.12 76)",
    warnTintLight: "oklch(0.95 0.03 75)",
    warnTintDark: "oklch(0.24 0.035 72)",
    dangerTintLight: "oklch(0.94 0.03 27)",
    dangerTintDark: "oklch(0.23 0.04 25)",
    movedLight: "oklch(0.48 0.12 260)",
    movedDark: "oklch(0.76 0.11 260)",
    movedTintLight: "oklch(0.94 0.02 260)",
    movedTintDark: "oklch(0.23 0.03 260)"
  },
  maia: {
    headingWeight: 500,
    headingTrack: "-0.015em",
    lightRaised: "oklch(0.935 0.013 75)",
    lightCodeBg: "oklch(0.955 0.010 75)",
    darkRaised: "oklch(0.235 0.013 55)",
    darkCodeBg: "oklch(0.155 0.010 55)",
    accentTintLight: "oklch(0.92 0.032 65)",
    accentTintDark: "oklch(0.27 0.038 50)",
    accentTextLight: "oklch(0.42 0.13 44)",
    accentTextDark: "oklch(0.82 0.11 48)",
    successLight: "oklch(0.45 0.12 152)",
    successDark: "oklch(0.74 0.12 154)",
    successTintLight: "oklch(0.94 0.03 152)",
    successTintDark: "oklch(0.24 0.035 154)",
    warnLight: "oklch(0.50 0.13 65)",
    warnDark: "oklch(0.80 0.13 72)",
    warnTintLight: "oklch(0.94 0.035 70)",
    warnTintDark: "oklch(0.26 0.04 68)",
    dangerTintLight: "oklch(0.94 0.035 22)",
    dangerTintDark: "oklch(0.24 0.045 22)",
    movedLight: "oklch(0.48 0.12 245)",
    movedDark: "oklch(0.76 0.12 245)",
    movedTintLight: "oklch(0.94 0.025 245)",
    movedTintDark: "oklch(0.24 0.035 245)"
  }
}

export const auditAllThemePresets = (): ReadonlyArray<{
  readonly style: ThemeStyle
  readonly scheme: "light" | "dark"
  readonly failures: ReadonlyArray<ContrastFailure>
}> => {
  const results: Array<{
    readonly style: ThemeStyle
    readonly scheme: "light" | "dark"
    readonly failures: ReadonlyArray<ContrastFailure>
  }> = []
  for (const style of STYLES) {
    const preset = VISUAL_PRESETS[style]
    for (const scheme of ["light", "dark"] as const) {
      const failures = auditThemeContrast(themeContrastPairs(preset[scheme]))
      if (failures.length > 0) {
        results.push({ style, scheme, failures })
      }
    }
  }
  return results
}

const renderPresetTokens = (name: ThemeStyle): string => {
  const p = VISUAL_PRESETS[name]
  const e = STYLE_EXTRAS[name]
  const sel = `${name === "nova" ? ":root, " : ""}[data-style="${name}"], :root:has(.ev-root[data-style="${name}"])`
  const chartDecls = p.chartLight
    .map(
      (c, i) =>
        `  --ev-chart-${String(i + 1)}: light-dark(${c}, ${p.chartDark[i] ?? c});`
    )
    .join("\n")

  return `${sel} {
  --ev-heading-weight: ${String(e.headingWeight)};
  --ev-heading-track: ${e.headingTrack};

  --ev-bg-standalone: light-dark(${p.light.background}, ${p.dark.background});
  --ev-fg: light-dark(${p.light.foreground}, ${p.dark.foreground});
  --ev-fg-muted: light-dark(${p.light.mutedForeground}, ${p.dark.mutedForeground});
  --ev-raised: light-dark(${e.lightRaised}, ${e.darkRaised});
  --ev-code-bg: light-dark(${e.lightCodeBg}, ${e.darkCodeBg});
  --ev-hairline: light-dark(${p.light.border}, ${p.dark.border});
  --ev-border-strong: light-dark(${p.light.inputBorder}, ${p.dark.inputBorder});

  --ev-accent: light-dark(${p.light.primary}, ${p.dark.primary});
  --ev-accent-fg: light-dark(${p.light.primaryForeground}, ${p.dark.primaryForeground});
  --ev-accent-tint: light-dark(${e.accentTintLight}, ${e.accentTintDark});
  --ev-accent-text: light-dark(${e.accentTextLight}, ${e.accentTextDark});
  --ev-ring: light-dark(${p.light.ring}, ${p.dark.ring});

  --ev-success: light-dark(${e.successLight}, ${e.successDark});
  --ev-success-tint: light-dark(${e.successTintLight}, ${e.successTintDark});
  --ev-warn: light-dark(${e.warnLight}, ${e.warnDark});
  --ev-warn-tint: light-dark(${e.warnTintLight}, ${e.warnTintDark});
  --ev-danger: light-dark(${p.light.destructive}, ${p.dark.destructive});
  --ev-danger-tint: light-dark(${e.dangerTintLight}, ${e.dangerTintDark});
  --ev-moved: light-dark(${e.movedLight}, ${e.movedDark});
  --ev-moved-tint: light-dark(${e.movedTintLight}, ${e.movedTintDark});

${chartDecls}
}`
}

export const generateVisualStylesheet = (
  blocks?: ReadonlyArray<VisualBlock>
): string => {
  const tags = new Set(blocks?.map((block) => block._tag))
  if (
    blocks?.some(
      (block) => Predicate.isTagged(block, "PrWorkbench") && block.graph
    )
  )
    tags.add("Graph")
  const uses = (...names: Array<VisualBlock["_tag"]>) =>
    blocks === undefined || names.some((name) => tags.has(name))
  const snappy = springLinearEasing({ stiffness: 420, damping: 41 }, 20)
  const smooth = springLinearEasing({ stiffness: 300, damping: 35 }, 24)

  return `/* Generated by effect-visual from effect-ui-extra WCAG-audited OKLCH presets and springs. */
:root {
  color-scheme: light dark;
  interpolate-size: allow-keywords;
  --ev-font-sans: 'Geist', var(--font-sans, system-ui, -apple-system, BlinkMacSystemFont, sans-serif);
  --ev-font-mono: 'Geist Mono', 'GeistMono Nerd Font', 'GeistMono NF', var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  --ev-spring: ${snappy.easing};
  --ev-spring-smooth: ${smooth.easing};
  --ev-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ev-dur-fast: 160ms;
  --ev-dur-spring: 340ms;
}

[data-color-scheme="light"] { color-scheme: light; }
[data-color-scheme="dark"] { color-scheme: dark; }
:root:has([data-color-scheme="light"]) { color-scheme: light; }
:root:has([data-color-scheme="dark"]) { color-scheme: dark; }

${STYLES.map(renderPresetTokens).join("\n\n")}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; padding: 0; background: transparent; }

body {
  font-family: var(--ev-font-sans);
  font-size: 0.9375rem;
  line-height: 1.5;
  color: var(--ev-fg);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

body[data-mode="standalone"] {
  background: var(--ev-bg-standalone);
  padding: clamp(24px, 6vw, 72px) clamp(16px, 5vw, 48px) 48px;
}

body[data-mode="standalone"] .ev-root {
  max-width: 48rem;
  margin-inline: auto;
}
body[data-mode="standalone"] .ev-root:has(.ev-wb-bar, .ev-canvas) { max-width: 980px; }

.ev-root {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 24px;
  color: var(--ev-fg);
  font-family: var(--ev-font-sans);
}

.ev-root a { color: var(--ev-accent-text); text-underline-offset: 0.18em; }
.ev-root :focus-visible { outline: 2px solid var(--ev-ring); outline-offset: -2px; }
.ev-root button { min-width: 0; overflow-wrap: anywhere; }
.ev-root input[type="range"]:focus-visible { outline-offset: 2px; }

.ev-intro, .ev-context { overflow-wrap: anywhere; }
.ev-intro .ev-title { font-size: clamp(26px, 5.3cqi, 42px); line-height: 1.1; letter-spacing: -0.035em; }
.ev-intro p, .ev-context p { margin: 6px 0 0; max-width: 62ch; }
.ev-intro .ev-finding { margin-top: 12px; font-size: clamp(16px, 2.45cqi, 18px); text-wrap: pretty; }
[data-mode="t3"] .ev-intro .ev-title { color: var(--ev-fg-muted); font: inherit; font-size: 15px; }
[data-mode="t3"] .ev-intro .ev-finding { margin-top: 4px; font-size: clamp(18px, 3cqi, 22px); font-weight: 600; line-height: 1.25; letter-spacing: -0.02em; text-wrap: balance; }
.ev-context { padding-block-start: 14px; border-block-start: 1px solid var(--ev-hairline); }
.ev-context p:first-child { margin-block-start: 0; }

.ev-standalone-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-block-start: 4px;
}

.ev-panel { min-width: 0; overflow-wrap: anywhere; }
.ev-panel + .ev-panel {
  border-block-start: 1px solid var(--ev-hairline);
  padding-block-start: 24px;
}

.ev-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 12px;
}

.ev-panel-head > div { flex: 1 1 280px; min-width: 0; }

.ev-title {
  margin: 0;
  font-family: var(--ev-font-sans);
  font-size: 19px;
  font-weight: var(--ev-heading-weight);
  letter-spacing: var(--ev-heading-track);
  line-height: 1.25;
  color: var(--ev-fg);
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.ev-sub {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--ev-fg-muted);
  max-width: 68ch;
  text-wrap: pretty;
}
.ev-context .ev-sub { font-size: 13px; }

.ev-mono { font-family: var(--ev-font-mono); font-variant-numeric: tabular-nums; }
.ev-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

.ev-badges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
.ev-badge {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--ev-fg);
}
.ev-badge-accent { color: var(--ev-accent-text); }
.ev-badge-ok { color: var(--ev-success); }
.ev-badge-warn { color: var(--ev-warn); }
.ev-badge-danger { color: var(--ev-danger); }

.ev-callout {
  padding: 6px 12px; border-inline-start: 2px solid var(--ev-border-strong);
  font-size: 14px; color: var(--ev-fg); text-wrap: pretty;
}
.ev-callout-ok { border-color: var(--ev-success); }
.ev-callout-warn { border-color: var(--ev-warn); }
.ev-callout-danger { border-color: var(--ev-danger); }

.ev-toolbar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px; margin-bottom: 10px;
}
.ev-toolbar-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }

.ev-seg {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px;
}

.ev-btn, .ev-chip, .ev-tab {
  appearance: none;
  border: 1px solid var(--ev-border-strong);
  background: var(--ev-raised);
  color: var(--ev-fg);
  font-family: var(--ev-font-sans);
  font-size: 12.5px;
  font-weight: 500;
  padding: 5px 10px;
  border-radius: 2px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: border-color var(--ev-dur-fast) var(--ev-ease-out),
              transform var(--ev-dur-fast) var(--ev-ease-out);
}
.ev-tab { border-color: transparent; background: transparent; color: var(--ev-fg-muted); }
.ev-chip { border-color: var(--ev-hairline); color: var(--ev-fg-muted); padding: 4px 10px; }
@media (prefers-reduced-motion: no-preference) {
  .ev-btn:active, .ev-chip:active, .ev-tab:active { transform: scale(0.96); }
}
.ev-tab[aria-selected="true"], .ev-tab[aria-checked="true"] {
  background: var(--ev-accent-tint); border-color: var(--ev-accent); color: var(--ev-accent-text);
}
.ev-btn[aria-pressed="true"], .ev-chip[aria-pressed="true"] {
  background: var(--ev-accent); border-color: var(--ev-accent); color: var(--ev-accent-fg);
}
.ev-chip[data-legal="true"] {
  border-color: var(--ev-accent); background: var(--ev-accent-tint); color: var(--ev-accent-text);
}
.ev-btn:disabled, .ev-chip:disabled { opacity: 0.42; cursor: not-allowed; transform: none; }

.ev-action, .ev-choices button {
  appearance: none; font: inherit; font-size: 14px; font-weight: 500;
  cursor: pointer; color: var(--ev-fg-muted); background: transparent;
  border: 0; padding: 6px 12px; min-height: 44px; min-width: 44px;
}
.ev-action { padding-inline: 6px; color: var(--ev-accent-text); text-decoration: underline; text-underline-offset: 4px; }
.ev-action[aria-disabled=true] { color: var(--ev-fg-muted); text-decoration: none; cursor: default; }
.ev-appearance { margin-block-start: -16px; }
.ev-appearance > button { font-size: 13px; }
.ev-standalone-bar .ev-btn {
  min-height: 44px; border: 0; border-radius: 0; background: transparent; color: var(--ev-fg-muted);
}
.ev-standalone-bar .ev-btn[aria-pressed="true"] {
  color: var(--ev-fg); text-decoration: underline 2px; text-underline-offset: 5px;
}
@media (hover: hover) {
  .ev-action:hover { text-decoration-thickness: 2px; }
  .ev-standalone-bar .ev-btn[aria-pressed="false"]:hover {
    color: var(--ev-fg); text-decoration: underline; text-underline-offset: 5px;
  }
  .ev-toggle:hover { text-decoration: underline; text-underline-offset: 3px; }
}
@media (pointer: coarse) { .ev-root button { min-height: 44px; } }

.ev-canvas { padding-block: 12px; margin-bottom: 10px; overflow-x: auto; position: relative; }
.ev-canvas svg { display: block; max-width: none; margin-inline: auto; }
.ev-canvas rect { rx: 2px; }

.ev-trace {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px;
  font-family: var(--ev-font-mono); font-size: 12px; color: var(--ev-fg-muted);
}
.ev-trace-step { padding: 2px 0; color: var(--ev-fg); }

.ev-trial-head { align-items: center; margin-bottom: 4px; }
.ev-trial-head > div { flex-basis: 0; }
.ev-controls {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 188px), 1fr));
  min-width: 0; gap: 6px 20px; align-items: end; margin-block-end: 18px;
}
.ev-choice-field { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; }
@container (min-width: 611px) {
  .ev-controls:has(.ev-choice-field + .ev-choice-field) .ev-field-label { flex-basis: 100%; }
}
.ev-choice-field .ev-field-label { color: var(--ev-fg); font-weight: 500; }
.ev-choices { display: flex; flex-wrap: wrap; }
.ev-choices button { border-block-end: 1px solid var(--ev-border-strong); font-variant-numeric: tabular-nums; min-inline-size: 44px; }
.ev-choices [aria-checked=true] {
  border-block-end: 3px solid var(--ev-accent-text); padding-block-end: 4px;
  color: var(--ev-accent-text);
}
@media (hover: hover) {
  .ev-choices button:hover, .ev-bar-row:hover { background: var(--ev-code-bg); }
}
@container (max-width: 610px) {
  .ev-controls:has(.ev-choice-field) { grid-template-columns: minmax(0, 1fr) fit-content(53%); gap: 6px 12px; }
  .ev-controls:has(.ev-choice-field) > * { grid-column: 1 / -1; }
  .ev-choice-field { display: grid; grid-template-columns: subgrid; column-gap: inherit; }
}
@container (max-width: 260px) {
  .ev-choice-field { display: flex; flex-direction: column; align-items: start; }
}
.ev-field { display: flex; flex-direction: column; min-width: 0; gap: 5px; }
.ev-field-label { display: flex; justify-content: space-between; gap: 8px; font-size: 14px; color: var(--ev-fg-muted); }
.ev-toggle {
  appearance: none; display: inline-flex; align-items: center; gap: 10px;
  min-height: 44px; padding: 6px 0; cursor: pointer; border: 0; background: transparent;
  font: inherit; font-weight: 500; text-align: start; color: var(--ev-fg);
}
.ev-toggle::before {
  content: ""; flex: 0 0 18px; height: 18px; border: 1px solid var(--ev-border-strong);
}
.ev-toggle[aria-pressed="true"]::before {
  background: var(--ev-accent); border-color: var(--ev-accent); outline: 3px solid var(--ev-bg-standalone); outline-offset: -4px;
}
@media (forced-colors: active) { .ev-toggle[aria-pressed="true"]::before { border: 6px solid ButtonText; } }
.ev-field-label strong { font-family: var(--ev-font-mono); font-weight: 500; color: var(--ev-fg); font-variant-numeric: tabular-nums; }
.ev-root input[type="range"] {
  align-self: stretch; min-width: 0; min-height: 44px; margin: 0 4px;
  accent-color: var(--ev-accent); cursor: pointer;
}
.ev-select, .ev-search {
  min-width: 0; min-height: 44px; border: 1px solid var(--ev-border-strong);
  background: var(--ev-code-bg); color: var(--ev-fg);
  font-family: var(--ev-font-sans); font-size: 1rem;
  padding: 5px 10px; border-radius: 2px;
}
.ev-search { width: min(100%, 20rem); }
.ev-search::placeholder { color: var(--ev-fg-muted); }
.ev-rates { display: grid; grid-template-columns: minmax(0, 1fr) minmax(20%, 2fr) auto auto; margin-block: 14px; gap: 8px 18px; }
.ev-rate { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; align-items: center; font-variant-numeric: tabular-nums; }
.ev-rate > :nth-child(n+3) { text-align: end; font: 14px var(--ev-font-mono); }
.ev-rate > strong:first-child { font-weight: 500; }
.ev-rate-rail { background: var(--ev-hairline); }
.ev-rate-rail span { display: block; height: 7px; background: var(--ev-accent); }
@container (max-width: 500px) {
  .ev-rates { grid-template-columns: 1fr auto auto; gap: 10px 8px; }
  .ev-rate-rail { grid-column: 1/-1; grid-row: 2; }
  .ev-rate { row-gap: 4px; }
}
.ev-variants { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: 20px; }
.ev-design { display: flex; flex-direction: column; background: transparent; color: inherit; border: 0; border-top: 2px solid var(--ev-hairline); padding: 10px 2px; text-align: start; font: inherit; cursor: pointer; }
.ev-design[aria-pressed=true] { border-color: var(--ev-accent); }
.ev-design-name, .ev-design-editor { font-weight: 500; font-size: 14px; color: var(--ev-fg-muted); }
.ev-design[aria-pressed=true] .ev-design-name { color: var(--ev-accent-text); }
.ev-mock { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; margin-top: 18px; }
.ev-mock-inline { flex-direction: row; align-items: center; justify-content: space-between; }
.ev-mock > * { min-width: 0; }
.ev-mock strong { display: block; margin-bottom: 4px; font-size: 18px; line-height: 1.25; }
.ev-mock-action { flex: 0 0 auto; max-width: 100%; padding: 9px 14px; border: 1px solid currentColor; font-weight: 500; }
.ev-mock-inline .ev-mock-action { max-width: 42%; }
.ev-mock-solid { background: var(--ev-fg); color: var(--ev-bg-standalone); border-color: var(--ev-fg); }
.ev-scenario { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-block-start: 8px; }
.ev-scenario span { color: var(--ev-fg-muted); font-size: 14px; }
.ev-scenario textarea { width: 100%; background: transparent; padding: 8px; font: inherit; color: inherit; border: 1px solid var(--ev-border-strong); }
.ev-result { padding-block: 14px; border-block-start: 1px solid var(--ev-fg); }
.ev-result p { margin: 6px 0 0; max-width: 64ch; text-wrap: pretty; }
.ev-kpis { display: flex; flex-wrap: wrap; gap: 4px 24px; margin: 0; }
.ev-kpi { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; min-width: 0; }
.ev-kpi-label { font-size: 14px; color: var(--ev-fg-muted); }
.ev-kpi-val { margin: 0; font-family: var(--ev-font-mono); font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--ev-fg); }
.ev-kpi-note { margin: 0; flex-basis: 100%; font-size: 13px; color: var(--ev-fg-muted); }
@container (max-width: 315px) {
  .ev-result p { min-block-size: 2lh; }
  .ev-kpis { column-gap: 14px; }
  .ev-kpi-label { font-size: 13px; }
  .ev-kpi-val { font-size: 16px; }
}
.ev-delta-pos { color: var(--ev-success); }
.ev-delta-neg { color: var(--ev-danger); }

.ev-chart-box { overflow-x: auto; overflow-wrap: anywhere; }
.ev-chart-box svg { display: block; max-width: none; margin-inline: auto; direction: ltr; font-variant-numeric: tabular-nums; }
.ev-chart-legend { display: flex; flex-wrap: wrap; gap: 10px 16px; margin-block-end: 8px; font-size: 13px; color: var(--ev-fg-muted); }
.ev-legend-item { display: inline-flex; align-items: center; gap: 6px; }
.ev-legend-swatch { width: 10px; height: 10px; flex-shrink: 0; }
.ev-legend-rule { width: 24px; flex-shrink: 0; border-block-start: 2px dashed var(--ev-fg); }
.ev-rule-vertical { height: 14px; width: 0; border-block-start: 0; border-inline-start: 2px solid var(--ev-fg); }
.ev-bars { display: grid; grid-template-columns: fit-content(26%) minmax(40px, 1fr) fit-content(24%); column-gap: clamp(8px, 1.9cqi, 18px); }
.ev-bars.ev-paired { grid-template-columns: fit-content(22%) repeat(2, minmax(32px, 1fr) fit-content(17%)); }
.ev-bars.ev-differences { grid-template-columns: fit-content(24%) minmax(36px, 1fr) repeat(2, fit-content(22%)); }
.ev-bar-row, .ev-bars-head {
  grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center;
  min-width: 0; min-height: 44px; padding: 0 6px; text-align: start;
  border: 0; color: var(--ev-fg); background: transparent; font: inherit; font-size: 14px;
}
.ev-bars-head { min-height: 30px; border-block-end: 1px solid var(--ev-hairline); color: var(--ev-fg-muted); font-size: 13px; }
.ev-bars-head > :first-child { grid-column: 2 / span 2; }
.ev-paired .ev-bars-head > :nth-child(2) { grid-column: 4 / span 2; }
.ev-differences .ev-bars-head > :last-child { text-align: end; }
.ev-bar-row { cursor: pointer; }
.ev-category { font-weight: 500; }
.ev-series { grid-column: 1 / -1; font-size: 13px; color: var(--ev-fg-muted); }
.ev-bar-row:has(.ev-series) .ev-category { grid-column: 1 / -1; }
.ev-bar-row:has(.ev-series) svg { grid-column: 1 / 3; }
.ev-bar-row .ev-measure { text-align: end; font-variant-numeric: tabular-nums; }
.ev-paired .ev-measure:last-child { font-weight: 600; }
.ev-bar-row[aria-pressed=true] { background: var(--ev-accent-tint); }
.ev-bar-row[aria-pressed=true] .ev-category { text-decoration: underline; text-underline-offset: 4px; }
.ev-bar-row > span { min-width: 0; padding-block: 4px; }
.ev-bar-row svg { min-width: 0; }
.ev-chart-readout { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 14px; color: var(--ev-fg-muted); }
.ev-chart-readout .ev-select { font-size: 14px; background: transparent; max-width: 100%; }
.ev-chart-readout output:not(:empty) { padding-block: 6px; }
@container (max-width: 510px) {
  .ev-bars + .ev-chart-readout output:not(:empty) { min-block-size: calc(2lh + 12px); }
}
@media (forced-colors: active) {
  .ev-chart-box svg { forced-color-adjust: auto; }
  .ev-bars rect { fill: CanvasText; }
  .ev-bars .ev-target-gap { stroke: Canvas; }
  .ev-bars .ev-target { stroke: CanvasText; }
  .ev-choices [aria-checked=true] { border-color: Highlight; }
}
.ev-chart-source { margin-top: 6px; font-size: 12px; color: var(--ev-fg-muted); overflow-wrap: anywhere; }

details.ev-fold { margin-top: 10px; border-block-start: 1px solid var(--ev-hairline); }
details.ev-fold > summary {
  padding-block: 12px; min-height: 44px; font-size: 13px; font-weight: 500;
  color: var(--ev-accent-text); cursor: pointer;
}
.ev-table-wrap { overflow-x: auto; }
.ev-table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.ev-table th, .ev-table td { text-align: start; padding: 8px 12px; border-bottom: 1px solid var(--ev-hairline); }
.ev-table th { font-size: 12px; font-weight: 600; color: var(--ev-fg-muted); background: var(--ev-raised); }
.ev-table tbody tr:last-child > * { border-bottom: 0; }
.ev-table th[scope="row"] { background: transparent; font-size: inherit; }
.ev-table caption { text-align: start; padding-block-end: 8px; }
.ev-table .ev-num { text-align: right; font-family: var(--ev-font-mono); }
@media screen {
  .ev-compare [data-view="before"] tr > :nth-child(3),
  .ev-compare [data-view="after"] tr > :nth-child(2) { display: none; }
  @container (max-width: 520px) {
    .ev-compare thead { position: absolute; clip-path: inset(50%); width: 1px; overflow: hidden; }
    .ev-compare tbody tr { display: grid; padding: 10px 0; border-top: 1px solid var(--ev-hairline); }
    .ev-compare tbody tr > * { padding: 3px 0; border: 0; }
    .ev-compare td { display: grid; grid-template-columns: 2fr 3fr; gap: 0 12px; }
    .ev-compare td::before { content: attr(data-heading); text-align: start; color: var(--ev-fg-muted); font-family: var(--ev-font-sans); }
    .ev-compare td .ev-sub { grid-column: 1 / -1; margin: 0; font-size: 13px; }
  }
}

.ev-code {
  margin-inline: 0; margin-block-end: 0; padding: 12px;
  background: var(--ev-code-bg); overflow-wrap: normal;
  font-family: var(--ev-font-mono); font-size: 12.5px; line-height: 1.55;
  color: var(--ev-fg); overflow-x: auto;
}
.ev-code code { font-family: inherit; }

.ev-wb-bar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px 12px; padding-block: 10px;
}

.ev-card { border-block-start: 2px solid var(--ev-hairline); }
.ev-card[data-reviewed="true"] { border-color: color-mix(in oklch, var(--ev-success) 45%, var(--ev-hairline)); }
.ev-card[data-focused="true"] { border-color: var(--ev-accent); }
.ev-card-head {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px; padding-block: 12px;
  border-bottom: 1px solid var(--ev-hairline);
}
.ev-card-toggle {
  appearance: none; border: 0; background: transparent; color: var(--ev-fg);
  font-family: var(--ev-font-mono); font-size: 13px; font-weight: 500;
  display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
  padding: 2px 0; text-align: start; overflow-wrap: anywhere;
}
.ev-card-body { padding-block: 12px; display: flex; flex-direction: column; gap: 10px; }

.ev-diff-scroll { overflow-x: auto; background: var(--ev-code-bg); }
.ev-diff-table {
  width: 100%; border-collapse: collapse; font-family: var(--ev-font-mono);
  font-size: 12px; line-height: 1.55; font-variant-numeric: tabular-nums;
}
.ev-diff-table td { padding: 1px 10px; white-space: pre; vertical-align: top; }
.ev-diff-ln { width: 36px; text-align: right; color: var(--ev-fg-muted); user-select: none; padding-inline: 6px; }
tr.ev-diff-add, td.ev-diff-add { background: var(--ev-success-tint); }
tr.ev-diff-del, td.ev-diff-del { background: var(--ev-danger-tint); }
tr.ev-diff-moved, td.ev-diff-moved { background: var(--ev-moved-tint); }
tr.ev-diff-hunk td { color: var(--ev-fg-muted); background: var(--ev-raised); font-size: 12px; padding-block: 3px; }
tr.ev-diff-comment td {
  white-space: normal; background: var(--ev-warn-tint);
  border-top: 1px solid color-mix(in oklch, var(--ev-warn) 35%, var(--ev-hairline));
  border-bottom: 1px solid color-mix(in oklch, var(--ev-warn) 35%, var(--ev-hairline));
  padding: 6px 12px; font-family: var(--ev-font-sans); font-size: 12.5px; color: var(--ev-fg);
}
.ev-diff-split-col { width: 50%; border-right: 1px solid var(--ev-hairline); }
.ev-diff-split-col:last-child { border-right: 0; }

.ev-syn-kw { color: light-dark(oklch(0.45 0.17 295), oklch(0.79 0.14 295)); font-weight: 500; }
.ev-syn-str { color: light-dark(oklch(0.42 0.14 150), oklch(0.79 0.13 152)); }
.ev-syn-num { color: light-dark(oklch(0.46 0.15 48), oklch(0.81 0.13 55)); }
.ev-syn-com { color: var(--ev-fg-muted); font-style: italic; }
.ev-syn-type { color: light-dark(oklch(0.44 0.14 225), oklch(0.80 0.12 220)); }

.ev-checklist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.ev-checklist label { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; cursor: pointer; }
.ev-checklist input[type="checkbox"] { margin-top: 2px; accent-color: var(--ev-accent); }
.ev-review-check { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--ev-fg-muted); cursor: pointer; }
.ev-review-check input { accent-color: var(--ev-accent); }

${uses("Scatter", "Connected", "Linked", "Requests") ? analysisStyles : ""}
${uses("Illustration", "Flow", "Map", "Simulation") ? sceneStyles : ""}
${uses("Stepper", "Graph", "Sequence", "Fsm", "Illustration", "Map") ? readingStyles : ""}
${uses("Figure") ? figureStyles : ""}
@media print {
  :root, .ev-root { color-scheme: light !important; }
  body[data-mode="standalone"] { padding: 0; background: white; font-size: 11pt; }
  .ev-appearance, .ev-chart-readout select, .ev-compare .ev-toolbar, .ev-trial-head .ev-action, .ev-trial-head + .ev-toolbar,
  .ev-scenario, .ev-chart-box:has(.ev-bars):not(:has([aria-pressed=true])) .ev-chart-readout, details.ev-fold:not([open]) { display: none; }
  .ev-chart-box, .ev-controls, .ev-bar-row, .ev-table tr, .ev-context { break-inside: avoid; }
  .ev-intro, .ev-panel-head, .ev-title { break-after: avoid; }
  .ev-code { white-space: pre-wrap; overflow-wrap: anywhere; }
  .ev-root { gap: 16px; print-color-adjust: exact; }
  .ev-panel + .ev-panel { padding-block-start: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
}
`
}
