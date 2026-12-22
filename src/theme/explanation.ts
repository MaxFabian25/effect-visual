/**
 * The look of an explanation page. Text, background and blue come from the host's theme when it has one, and the
 * lines are mixed from the text colour. The names in `--ev-*` are the ones that `FigureView` paints with.
 */
export const explanationStyles = `
:root {
  color-scheme: light dark;
  --bg: var(--background, light-dark(#fdfdfc, #101010));
  --fg: var(--foreground, light-dark(#1c1b18, #eeeeee));
  --second: color-mix(in srgb, var(--fg) 74%, var(--bg));
  --line: color-mix(in srgb, var(--fg) 48%, var(--bg));
  --hair: color-mix(in srgb, var(--fg) 14%, var(--bg));
  --zone: color-mix(in srgb, var(--fg) 9%, transparent);
  --blue: var(--info, light-dark(#0b68cb, #41a4ff));
  --fill: color-mix(in srgb, var(--blue) 28%, var(--bg));
  --red: light-dark(#c62a2f, #ff7b7f);
  --green: light-dark(#18794e, #4cc38a);
  --sans: 'Geist', var(--font-sans, system-ui, sans-serif);
  --mono: 'Geist Mono', var(--font-mono, ui-monospace, monospace);
  --value: 14px;
  --ev-fg: var(--fg);
  --ev-fg-muted: var(--second);
  --ev-accent-text: var(--blue);
  --ev-accent-tint: var(--fill);
  --ev-success: var(--green);
  --ev-warn: var(--red);
  --ev-bg-standalone: var(--bg);
}
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; color: var(--fg); font: 400 17px/27px var(--sans); -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
body[data-mode="standalone"] { padding: 48px 32px 56px; background: var(--bg); }
main { max-width: 680px; margin: 0 auto; overflow-wrap: break-word; }
h1, h2, h3, p, figure, ul { margin: 0; padding: 0; }
h1 { font-size: 28px; line-height: 35px; font-weight: 600; letter-spacing: -.015em; text-wrap: balance; }
h2 { font-size: 21px; line-height: 28px; font-weight: 600; letter-spacing: -.005em; }
h3 { font-size: 17px; line-height: 24px; font-weight: 600; }
p, li { max-width: 620px; text-wrap: pretty; }
h1 + p { margin-top: 12px; }
h2 + p, p + p { margin-top: 8px; }
section { margin-top: 48px; }
/* A word that doesn't fit in a figure sticks out, so that the browser check reports it. */
figure { margin-top: 24px; font-size: 15px; line-height: 20px; overflow-wrap: normal; }
.step > span, .span .text { min-width: 0; }
figcaption { margin-top: 24px; max-width: 620px; color: var(--second); font-size: 15px; line-height: 22px; text-wrap: pretty; }
code { font-family: var(--mono); font-size: .92em; font-variant-numeric: tabular-nums; }
figure code, .when .code { font: var(--value)/20px var(--mono); }
ul { list-style: none; display: grid; gap: 14px; margin-top: 12px; }
li b { display: block; font-weight: 550; }
footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid var(--hair); color: var(--second); font-size: 14px; line-height: 21px; }
a { color: inherit; text-underline-offset: .18em; }
svg { flex: none; fill: none; stroke: currentColor; }
img { display: block; max-width: 100%; height: auto; outline: 1px solid var(--hair); }
.second { color: var(--second); }
.panel + .panel { margin-top: 28px; }
/* A label on a line breaks the line */
[data-ev-over] { position: relative; z-index: 1; background: var(--bg); box-shadow: 3px 0 var(--bg), -3px 0 var(--bg); }
.name > [data-ev-over] { background: none; box-shadow: none; }

/* Fit */
.states { display: grid; gap: 20px; }
.state { display: grid; grid-template-columns: 140px 1fr 104px; column-gap: 16px; align-items: center; }
.when > span { display: block; overflow-wrap: anywhere; }
.piece { display: flex; grid-column: 2; }
.head { color: var(--second); margin-bottom: -10px; }
.head .piece > * { flex: 1; }
.head .piece > :last-child { padding-left: 26px; }
.half { position: relative; display: flex; align-items: center; flex: 1 1 0; min-width: 0; min-height: 60px; padding: 8px 28px 8px 14px; color: var(--second); --edge: var(--line); --in: var(--bg); }
.half.new { color: var(--fg); --edge: var(--blue); --in: var(--fill); }
.half.right { margin-left: -27px; padding: 8px 14px 8px 36px; }
.apart .half.right { margin-left: -8px; }
.half .part { position: relative; min-width: 0; overflow-wrap: anywhere; background: var(--in); }
.shape { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.shape .edge { overflow: visible; }
.shape rect { height: calc(100% - 1px); fill: var(--in); stroke: var(--edge); }
.shape path.f { stroke: none; fill: var(--in); }
.shape line.f { stroke: var(--in); }
.shape .s { stroke: var(--edge); }
.verdict { display: flex; align-items: center; gap: 7px; white-space: nowrap; }
.verdict svg { width: 15px; height: 15px; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.good svg { color: var(--green); }
.bad svg { color: var(--red); }

/* Steps */
.steps { position: relative; display: grid; grid-template-columns: repeat(var(--columns), 1fr); margin-top: 10px; }
.step { grid-row: 1; grid-column: var(--column); display: flex; align-items: center; min-width: 0; min-height: 52px; padding: 6px 12px; border: 1px solid var(--line); border-left-width: 0; }
.step code { overflow-wrap: anywhere; }
.step.first { border-left-width: 1px; border-radius: 6px 0 0 6px; }
.step.last { border-radius: 0 6px 6px 0; }
.step.new { position: relative; border: 1px solid var(--blue); background: var(--fill); }
.step.new:not(.first) { margin-left: -1px; }
.step.skipped { color: var(--second); border-style: dashed; background: none; }
.stop { grid-row: 2; grid-column: 1 / -1; padding-top: 8px; text-wrap: balance; }
.stop.left { padding-right: 12px; width: var(--at); text-align: right; }
.stop.right { padding-left: calc(var(--at) + 12px); }
.stop i { position: absolute; top: -6px; bottom: 0; left: min(var(--at) - 2px, 100% - 3px); width: 3px; background: var(--fg); }

/* Timeline and Amounts share a plot: a column of names, a scale, and at most one line across it */
.plot { --names: var(--column); --keep: 0px; margin-top: 4px; }
.plot.amounts { --keep: var(--wide); margin-top: 0; }
.over { --line-at: calc((100% - var(--keep)) * var(--share)); display: flex; margin: 0 0 4px var(--names); min-height: 20px; text-wrap: balance; }
.over.left > span { width: calc(var(--line-at) + 1.5px); min-width: 0; text-align: right; }
.over.right > span { margin-left: max(0px, var(--line-at) - 1.5px); }
.rows { position: relative; display: grid; row-gap: 10px; }
.amounts .over + .rows { padding-top: 10px; }
.row { display: grid; grid-template-columns: var(--names) 1fr; align-items: center; }
.name > span { display: block; padding-right: 12px; }
.lane { position: relative; height: 36px; margin-right: var(--keep); }
.line { position: absolute; inset: 0 var(--keep) 0 var(--names); pointer-events: none; }
.line i { position: absolute; top: 0; bottom: 0; left: clamp(0px, var(--at) - 1.5px, 100% - 3px); width: 3px; background: var(--fg); }
.ticks { position: relative; height: 32px; margin-left: var(--names); color: var(--second); }
.ticks .centred { top: 8px; }
.ticks i { position: absolute; top: 30px; left: min(var(--at), 100% - 1px); width: 1px; height: 8px; background: var(--line); }
.centred { position: absolute; --w: calc(var(--chars) * .6 * var(--value)); left: clamp(0px, var(--at) - var(--w) / 2, 100% - var(--w)); white-space: nowrap; }
.length { position: relative; height: 20px; margin: 6px 0 0 var(--names); }
.zone { position: absolute; top: 0; bottom: 0; left: var(--from); right: calc(100% - var(--to)); background: var(--zone); }
.row:has(+ .row) .zone { bottom: -10px; }
.row:has(> .under) .zone { bottom: -22px; }
.row:has(> .under):has(+ .row) .zone { bottom: -32px; }
.span { position: absolute; top: 0; bottom: 0; left: var(--from); right: calc(100% - var(--to)); display: flex; align-items: center; border: 1px solid var(--line); border-radius: 6px; color: var(--second); white-space: nowrap; }
.span.new { color: var(--fg); border-color: var(--blue); background: var(--fill); }
.span.opens { border-left: 0; border-top-left-radius: 0; border-bottom-left-radius: 0; }
.span .text { padding-left: calc(var(--label) + 10px); }
.span.flush .text { padding-left: 0; }
.span.runs-on, .span.meets-next { border-right: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
.under { position: relative; grid-column: 2; height: 22px; }
.under > * { position: absolute; top: 2px; --w: var(--wide); left: clamp(0px, var(--at) - var(--w) / 2, 100% - var(--w)); min-width: var(--w); text-align: center; white-space: nowrap; }
.beside { position: absolute; top: 0; bottom: 0; display: flex; align-items: center; white-space: nowrap; }
.beside.right { left: calc(var(--at) + 10px); }
.beside.left { right: calc(100% - var(--at) + 10px); }
.amounts .rows::before, .amounts .lane::before { content: ""; position: absolute; top: 0; bottom: 0; width: 1px; background: var(--line); }
.amounts .rows::before { left: var(--names); }
.amounts .lane::before { left: 0; }
.bar { position: absolute; top: 0; bottom: 0; left: 0; width: var(--to); display: flex; align-items: center; justify-content: flex-end; border: 1px solid var(--line); border-left: 0; border-radius: 0 6px 6px 0; white-space: nowrap; }
.bar code { padding-right: 10px; }
.bar.new { border-color: var(--blue); background: var(--fill); }

/* Layers */
.layer { display: grid; grid-template-columns: var(--column) 1fr; align-items: center; padding: 12px 0; border-top: 1px solid var(--hair); }
.layer > span { padding-right: 12px; }
.name > span, .layer > span, .drawing h3, .view h3 { min-width: 0; overflow-wrap: break-word; }
.layer:last-child, .layer:has(+ .passes) { border-bottom: 1px solid var(--hair); }
.passes + .layer { border-top: 1px solid var(--hair); }
.parts { display: flex; flex-wrap: wrap; gap: 4px 24px; }
.parts .part { min-height: 32px; padding: 6px 0; }
.parts .part.new { padding: 5px 10px; border: 1px solid var(--blue); border-radius: 6px; background: var(--fill); }
.passes { margin-left: var(--column); padding: 10px 0 10px 12px; border-left: 1px solid var(--line); color: var(--second); }

/* Views */
.views { display: grid; gap: 28px 24px; align-items: start; }
.views.side { grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); }
.view > :last-child { margin-top: 10px; }
.output { padding: 10px 0; border: 1px solid var(--hair); font: var(--value)/20px var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
.output > div { padding: 1px 14px; }
.output .new { background: var(--fill); box-shadow: inset 3px 0 var(--blue); }

/* Drawing: the text of a drawing scales with it, so its size here gives about 15 px on the page */
.drawings { display: grid; gap: 28px 32px; }
.drawing svg { display: block; width: 100%; max-width: 400px; margin: 12px auto 0; font-size: 12px; }
.drawing text { stroke: none; fill: var(--fg); }
.of-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.of-2 svg { font-size: 15.5px; }
.of-3 .drawing { display: grid; grid-template-columns: 140px 1fr; column-gap: 16px; align-items: center; }
.of-3 svg { margin-top: 0; }

/* The page layout counts on 664 px, so every narrower screen gets the one for a phone. Paper has room for the page. */
@media screen and (max-width: 727px) {
  :root { --value: 13px; }
  body[data-mode="standalone"] { padding: 32px 16px 48px; }
  figure { font-size: 14px; }
  .state { grid-template-columns: 1fr auto; row-gap: 8px; }
  .piece { grid-column: 1 / -1; grid-row: 2; }
  .when { display: flex; flex-wrap: wrap; column-gap: 8px; }
  .head .piece { grid-row: 1; }
  .states { gap: 24px; }
  .half { padding-left: 10px; }
  .under { grid-column: 1; }
  .under > * { --w: var(--narrow); }
  .step { padding: 6px 8px; line-height: 18px; }
  .plot { --names: 0px; }
  .plot.amounts { --keep: var(--narrow); }
  .row { grid-template-columns: minmax(0, 1fr); row-gap: 2px; }
  .name { display: flex; flex-wrap: wrap; column-gap: 8px; }
  .name > span { padding: 0; }
  .name > [data-ev-over] { background: var(--bg); box-shadow: 3px 0 var(--bg); }
  .lane { height: 34px; }
  .amounts .rows::before { content: none; }
  .row:has(+ .row) .zone { bottom: 0; }
  .row:has(> .under) .zone, .row:has(> .under):has(+ .row) .zone { bottom: -24px; }
  .layer { grid-template-columns: minmax(0, 1fr); row-gap: 4px; }
  .passes { margin-left: 14px; }
  .views.side, .of-2 { grid-template-columns: minmax(0, 1fr); }
  .drawing svg, .of-2 svg { font-size: 12.5px; }
  .of-3 .drawing { grid-template-columns: minmax(0, 1fr); row-gap: 12px; }
  .stack .steps { grid-template-columns: minmax(0, 1fr); }
  .stack .step { grid-row: auto; grid-column: 1; min-height: 36px; border: 1px solid var(--line); border-top-width: 0; border-radius: 0; }
  .stack .step.first { border-top-width: 1px; border-radius: 6px 6px 0 0; }
  .stack .stop + .step { border-top-width: 1px; }
  .stack .step.last { border-radius: 0 0 6px 6px; }
  .stack .step.new { margin: -1px 0 0; border: 1px solid var(--blue); }
  .stack .step.skipped { border-style: dashed; }
  .stack .stop { position: relative; grid-row: auto; width: auto; padding: 11px 0 10px 8px; text-align: left; }
  .stack .stop i { inset: 0 0 auto; width: auto; height: 3px; }
}
@page { margin: 14mm; }
@media print {
  :root:has(body[data-mode="standalone"]) { color-scheme: light; --bg: #fff; }
  body[data-mode="standalone"] { padding: 0; font-size: 16px; line-height: 23px; }
  .panel + .panel { margin-top: 20px; }
  section { margin-top: 28px; }
  figure, figcaption { margin-top: 18px; }
  footer { margin-top: 20px; padding-top: 10px; }
  .panel, .states, .plot, .layers, .view, .drawing, li, footer { break-inside: avoid; }
  h2, h3, h2 + p { break-after: avoid; }
  img { max-height: 200mm; width: auto; }
}
`
