import { springLinearEasing } from "effect-ui-extra/motion"
import { VISUAL_PRESETS } from "effect-ui-extra/registry"
import { auditThemeContrast, themeContrastPairs } from "effect-ui-extra/theme"
import type { ContrastFailure } from "effect-ui-extra/theme"
import type { ThemeStyle } from "../schema/common.js"

const STYLES: ReadonlyArray<ThemeStyle> = ["nova", "vega", "maia"]

interface StyleExtras {
  readonly headingFont: string
  readonly headingWeight: number
  readonly headingTrack: string
  readonly rOuter: string
  readonly rInner: string
  readonly rPill: string
  readonly lightSurface: string
  readonly lightRaised: string
  readonly lightCodeBg: string
  readonly darkSurface: string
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
  readonly shadow: string
}

const STYLE_EXTRAS: Record<ThemeStyle, StyleExtras> = {
  nova: {
    headingFont: "var(--ev-font-sans)",
    headingWeight: 600,
    headingTrack: "-0.02em",
    rOuter: "12px",
    rInner: "8px",
    rPill: "6px",
    lightSurface: "oklch(0.975 0.004 260)",
    lightRaised: "oklch(0.945 0.006 260)",
    lightCodeBg: "oklch(0.96 0.005 260)",
    darkSurface: "oklch(0.175 0.011 260)",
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
    movedTintDark: "oklch(0.24 0.045 300)",
    shadow:
      "light-dark(0 1px 2px oklch(0 0 0 / 0.06), inset 0 1px 0 oklch(1 0 0 / 0.06))"
  },
  vega: {
    headingFont: "var(--ev-font-sans)",
    headingWeight: 500,
    headingTrack: "-0.025em",
    rOuter: "10px",
    rInner: "6px",
    rPill: "4px",
    lightSurface: "oklch(0.975 0.002 250)",
    lightRaised: "oklch(0.94 0.004 250)",
    lightCodeBg: "oklch(0.96 0.002 250)",
    darkSurface: "oklch(0.165 0.004 250)",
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
    movedTintDark: "oklch(0.23 0.03 260)",
    shadow: "none"
  },
  maia: {
    headingFont: "var(--ev-font-serif)",
    headingWeight: 500,
    headingTrack: "-0.015em",
    rOuter: "14px",
    rInner: "9px",
    rPill: "999px",
    lightSurface: "oklch(0.968 0.010 75)",
    lightRaised: "oklch(0.935 0.013 75)",
    lightCodeBg: "oklch(0.955 0.010 75)",
    darkSurface: "oklch(0.185 0.011 55)",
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
    movedTintDark: "oklch(0.24 0.035 245)",
    shadow:
      "light-dark(0 1px 3px oklch(0.25 0.02 60 / 0.08), inset 0 1px 0 oklch(0.95 0.02 70 / 0.06))"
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
  const sel =
    name === "nova" ? ':root, [data-style="nova"]' : `[data-style="${name}"]`
  const chartDecls = p.chartLight
    .map(
      (c, i) =>
        `  --ev-chart-${String(i + 1)}: light-dark(${c}, ${p.chartDark[i] ?? c});`
    )
    .join("\n")

  return `${sel} {
  --ev-heading-font: ${e.headingFont};
  --ev-heading-weight: ${String(e.headingWeight)};
  --ev-heading-track: ${e.headingTrack};
  --ev-r-outer: ${e.rOuter};
  --ev-r-inner: ${e.rInner};
  --ev-r-pill: ${e.rPill};

  --ev-bg-standalone: light-dark(${p.light.background}, ${p.dark.background});
  --ev-fg: light-dark(${p.light.foreground}, ${p.dark.foreground});
  --ev-fg-muted: light-dark(${p.light.mutedForeground}, ${p.dark.mutedForeground});
  --ev-surface: light-dark(${e.lightSurface}, ${e.darkSurface});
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
  --ev-shadow: ${e.shadow};
}`
}

export const generateVisualStylesheet = (): string => {
  const snappy = springLinearEasing({ stiffness: 420, damping: 41 }, 20)
  const smooth = springLinearEasing({ stiffness: 300, damping: 35 }, 24)

  return `/* Generated by effect-visual from effect-ui-extra WCAG-audited OKLCH presets and springs. */
:root {
  color-scheme: light dark;
  interpolate-size: allow-keywords;
  --ev-font-sans: 'Geist', var(--font-sans, system-ui, -apple-system, BlinkMacSystemFont, sans-serif);
  --ev-font-mono: 'Geist Mono', var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  --ev-font-serif: 'Geist Serif', Georgia, serif;
  --ev-spring: ${snappy.easing};
  --ev-spring-smooth: ${smooth.easing};
  --ev-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ev-dur-fast: 160ms;
  --ev-dur-spring: 340ms;
}

[data-color-scheme="light"] { color-scheme: light; }
[data-color-scheme="dark"] { color-scheme: dark; }
body[data-mode="standalone"]:has([data-color-scheme="light"]) { color-scheme: light; }
body[data-mode="standalone"]:has([data-color-scheme="dark"]) { color-scheme: dark; }

${STYLES.map(renderPresetTokens).join("\n\n")}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; padding: 0; background: transparent; }

body {
  font-family: var(--ev-font-sans);
  font-size: 14px;
  line-height: 1.5;
  color: var(--ev-fg);
  font-synthesis: none;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

body[data-mode="standalone"] {
  background: var(--ev-bg-standalone);
  padding: 24px 20px 64px;
}

body[data-mode="standalone"] .ev-root {
  max-width: 980px;
  margin-inline: auto;
}

.ev-root {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: var(--ev-fg);
  font-family: var(--ev-font-sans);
}

.ev-root a { color: var(--ev-accent-text); text-underline-offset: 0.18em; }
.ev-root :focus-visible { outline: 2px solid var(--ev-ring); outline-offset: 2px; }

.ev-standalone-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--ev-r-outer);
  background: var(--ev-surface);
  border: 1px solid var(--ev-hairline);
}

.ev-panel {
  background: var(--ev-surface);
  border: 1px solid var(--ev-hairline);
  border-radius: var(--ev-r-outer);
  padding: 16px;
  box-shadow: var(--ev-shadow);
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
  font-family: var(--ev-heading-font);
  font-size: 17px;
  font-weight: var(--ev-heading-weight);
  letter-spacing: var(--ev-heading-track);
  line-height: 1.25;
  color: var(--ev-fg);
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.ev-sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--ev-fg-muted);
  max-width: 68ch;
  text-wrap: pretty;
}

.ev-mono { font-family: var(--ev-font-mono); font-variant-numeric: tabular-nums; }
.ev-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

.ev-badges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ev-badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: var(--ev-r-pill);
  font-family: var(--ev-font-mono); font-size: 12px; font-weight: 500;
  font-variant-numeric: tabular-nums;
  border: 1px solid var(--ev-hairline); background: var(--ev-raised); color: var(--ev-fg);
}
.ev-badge-accent { background: var(--ev-accent-tint); color: var(--ev-accent-text); border-color: color-mix(in oklch, var(--ev-accent) 40%, transparent); }
.ev-badge-ok { background: var(--ev-success-tint); color: var(--ev-success); border-color: color-mix(in oklch, var(--ev-success) 35%, transparent); }
.ev-badge-warn { background: var(--ev-warn-tint); color: var(--ev-warn); border-color: color-mix(in oklch, var(--ev-warn) 35%, transparent); }
.ev-badge-danger { background: var(--ev-danger-tint); color: var(--ev-danger); border-color: color-mix(in oklch, var(--ev-danger) 35%, transparent); }

.ev-callout {
  padding: 10px 12px; border-radius: var(--ev-r-inner);
  border: 1px solid var(--ev-hairline); background: var(--ev-raised);
  font-size: 13px; color: var(--ev-fg); text-wrap: pretty;
}
.ev-callout-ok { border-color: color-mix(in oklch, var(--ev-success) 42%, var(--ev-hairline)); background: var(--ev-success-tint); }
.ev-callout-warn { border-color: color-mix(in oklch, var(--ev-warn) 42%, var(--ev-hairline)); background: var(--ev-warn-tint); }
.ev-callout-danger { border-color: color-mix(in oklch, var(--ev-danger) 42%, var(--ev-hairline)); background: var(--ev-danger-tint); }

.ev-toolbar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px; margin-bottom: 10px;
}
.ev-toolbar-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }

.ev-seg {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px;
  padding: 3px; border-radius: calc(var(--ev-r-inner) + 3px);
  background: var(--ev-code-bg); border: 1px solid var(--ev-hairline);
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
  border-radius: var(--ev-r-inner);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: background var(--ev-dur-fast) var(--ev-ease-out),
              color var(--ev-dur-fast) var(--ev-ease-out),
              border-color var(--ev-dur-fast) var(--ev-ease-out),
              transform var(--ev-dur-fast) var(--ev-ease-out);
}
.ev-tab { border-color: transparent; background: transparent; color: var(--ev-fg-muted); }
.ev-chip { border-color: var(--ev-hairline); color: var(--ev-fg-muted); padding: 4px 10px; }
.ev-btn:active, .ev-chip:active, .ev-tab:active { transform: scale(0.97); }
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

.ev-canvas {
  background: var(--ev-code-bg);
  border: 1px solid var(--ev-hairline);
  border-radius: var(--ev-r-inner);
  padding: 12px;
  margin-bottom: 10px;
  overflow-x: auto;
  position: relative;
}
.ev-canvas-pan { cursor: grab; touch-action: none; }
.ev-canvas-pan[data-panning="true"] { cursor: grabbing; }
.ev-canvas svg { display: block; max-width: none; margin-inline: auto; }

.ev-inspector {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px 14px; padding: 10px 12px; border-radius: var(--ev-r-inner);
  background: var(--ev-raised); border: 1px solid var(--ev-hairline); font-size: 13px;
}

.ev-trace {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px;
  font-family: var(--ev-font-mono); font-size: 12px; color: var(--ev-fg-muted);
}
.ev-trace-step {
  padding: 2px 7px; border-radius: var(--ev-r-pill);
  background: var(--ev-code-bg); border: 1px solid var(--ev-hairline); color: var(--ev-fg);
}

.ev-controls {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 12px; align-items: end; margin-bottom: 12px;
}
.ev-field { display: flex; flex-direction: column; gap: 5px; }
.ev-field-label { display: flex; justify-content: space-between; font-size: 12.5px; color: var(--ev-fg-muted); }
.ev-field-label strong { font-family: var(--ev-font-mono); font-weight: 500; color: var(--ev-fg); font-variant-numeric: tabular-nums; }
.ev-root input[type="range"] { width: 100%; accent-color: var(--ev-accent); cursor: pointer; }
.ev-select, .ev-search {
  appearance: none; border: 1px solid var(--ev-border-strong);
  background: var(--ev-code-bg); color: var(--ev-fg);
  font-family: var(--ev-font-sans); font-size: 13px;
  padding: 5px 10px; border-radius: var(--ev-r-inner);
}
.ev-search { min-width: 170px; }
.ev-search::placeholder { color: var(--ev-fg-muted); }

.ev-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 12px; }
.ev-kpi { padding: 10px 12px; border-radius: var(--ev-r-inner); background: var(--ev-raised); border: 1px solid var(--ev-hairline); }
.ev-kpi-label { font-size: 12px; color: var(--ev-fg-muted); }
.ev-kpi-val { margin-top: 3px; font-family: var(--ev-font-mono); font-size: 20px; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: var(--ev-fg); }
.ev-kpi-note { margin-top: 2px; font-family: var(--ev-font-mono); font-size: 12px; color: var(--ev-fg-muted); }
.ev-delta-pos { color: var(--ev-success); }
.ev-delta-neg { color: var(--ev-danger); }

.ev-compare-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@container (max-width: 520px) { .ev-compare-grid { grid-template-columns: 1fr; } }

.ev-chart-box {
  background: var(--ev-code-bg); border: 1px solid var(--ev-hairline);
  border-radius: var(--ev-r-inner); padding: 10px 12px 8px;
  overflow-x: auto;
}
.ev-chart-box svg { display: block; max-width: none; margin-inline: auto; }
.ev-chart-legend { display: flex; flex-wrap: wrap; gap: 10px 16px; margin-bottom: 8px; font-size: 12px; color: var(--ev-fg-muted); }
.ev-legend-item { display: inline-flex; align-items: center; gap: 6px; }
.ev-legend-swatch { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
.ev-chart-readout { min-height: 22px; margin-top: 6px; font-family: var(--ev-font-mono); font-size: 12px; color: var(--ev-fg-muted); }
.ev-chart-source { margin-top: 6px; font-size: 12px; color: var(--ev-fg-muted); }

details.ev-fold {
  margin-top: 10px; border: 1px solid var(--ev-hairline);
  border-radius: var(--ev-r-inner); background: var(--ev-surface); overflow: hidden;
}
details.ev-fold > summary {
  list-style: none; padding: 6px 10px; font-size: 12px; font-weight: 500;
  color: var(--ev-fg-muted); cursor: pointer; background: var(--ev-raised);
}
details.ev-fold > summary::-webkit-details-marker { display: none; }

.ev-table-wrap { overflow-x: auto; border: 1px solid var(--ev-hairline); border-radius: var(--ev-r-inner); background: var(--ev-code-bg); }
.ev-table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.ev-table th, .ev-table td { text-align: left; padding: 8px 12px; border-bottom: 1px solid var(--ev-hairline); }
.ev-table th { font-size: 12px; font-weight: 600; color: var(--ev-fg-muted); background: var(--ev-raised); }
.ev-table tr:last-child td { border-bottom: 0; }
.ev-table .ev-num { text-align: right; font-family: var(--ev-font-mono); }

.ev-code {
  margin: 0; padding: 12px; border-radius: var(--ev-r-inner);
  background: var(--ev-code-bg); border: 1px solid var(--ev-hairline);
  font-family: var(--ev-font-mono); font-size: 12.5px; line-height: 1.55;
  color: var(--ev-fg); overflow-x: auto;
}

.ev-wb-bar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px 12px; padding: 10px 12px; border-radius: var(--ev-r-outer);
  background: var(--ev-surface); border: 1px solid var(--ev-hairline);
}

.ev-card {
  background: var(--ev-surface); border: 1px solid var(--ev-hairline);
  border-radius: var(--ev-r-outer); box-shadow: var(--ev-shadow); overflow: hidden;
}
.ev-card[data-reviewed="true"] { border-color: color-mix(in oklch, var(--ev-success) 45%, var(--ev-hairline)); }
.ev-card[data-focused="true"] { border-color: var(--ev-accent); }
.ev-card-head {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px; padding: 10px 14px; background: var(--ev-raised);
  border-bottom: 1px solid var(--ev-hairline);
}
.ev-card-toggle {
  appearance: none; border: 0; background: transparent; color: var(--ev-fg);
  font-family: var(--ev-font-mono); font-size: 13px; font-weight: 500;
  display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
  padding: 2px 0; text-align: left; overflow-wrap: anywhere;
}
.ev-card-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }

.ev-diff-scroll { overflow-x: auto; border: 1px solid var(--ev-hairline); border-radius: var(--ev-r-inner); background: var(--ev-code-bg); }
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

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
}
`
}
