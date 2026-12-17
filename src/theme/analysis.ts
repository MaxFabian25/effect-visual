export const analysisStyles = `
.ev-analysis { font-variant-numeric: tabular-nums; }
.ev-analysis output { display: block; margin-top: 10px; font-size: 14px; }
.ev-analysis .ev-chart-readout output { margin-top: 0; }
.ev-linked { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 16px 24px; }
.ev-linked .ev-bars { align-content: start; grid-template-columns: fit-content(36%) minmax(32px, 1fr) fit-content(30%); }
.ev-linked .ev-bars-head > :first-child { grid-column: 1 / -1; }
.ev-scale-labels { display: flex; justify-content: space-between; gap: 12px; color: var(--ev-fg-muted); font-size: 13px; }
.ev-scale-labels:has(> :only-child) { justify-content: center; }
.ev-range-list { padding-inline: 10px; }
.ev-range-row {
  display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;
  column-gap: 12px; width: 100%; padding: 8px 0; color: inherit; text-align: start;
  border: 0; background: transparent; font: inherit; font-size: 14px;
}
.ev-range-row svg { overflow: visible; display: block; }
.ev-range-row .ev-range-reading { color: var(--ev-fg-muted); }
.ev-range-row strong { color: var(--ev-fg); font-weight: 600; }
button.ev-range-row { cursor: pointer; }
.ev-root button.ev-range-row:focus-visible { outline-offset: 6px; }
.ev-range-row[aria-pressed=true] .ev-category { text-decoration: underline; text-underline-offset: 4px; }
.ev-open-dot, .ev-solid-dot { flex-shrink: 0; border-radius: 50%; width: 10px; height: 10px; }
.ev-open-dot { border: 2px solid var(--ev-fg); }
.ev-solid-dot { background: var(--ev-chart-1); }
.ev-scatter {
  display: grid; grid-template-columns: fit-content(23%) minmax(0, 1fr);
  gap: 0 20px; padding: 16px 18px 12px 0; font-size: 14px;
}
.ev-scatter > .ev-scale-labels:first-child { flex-direction: column-reverse; text-align: end; line-height: 1; margin-block: -6px; }
.ev-scatter > .ev-scale-labels:nth-child(3) { grid-column: 2; padding-top: 14px; }
.ev-scatter > span { grid-column: 2; text-align: center; }
.ev-scatter-plot {
  position: relative; height: clamp(180px, 45cqi, 300px);
  background: linear-gradient(var(--ev-hairline) 1px, transparent 1px) 0 0 / 100% 25%;
  border-bottom: 1px solid var(--ev-hairline);
}
.ev-whisker { position: relative; height: 16px; width: 2px; margin-inline: 5px; background: currentColor; }
.ev-whisker::before, .ev-whisker::after {
  position: absolute; left: -5px; content: ""; height: 2px; width: 12px; background: currentColor;
}
.ev-whisker::after { bottom: 0; }
.ev-scatter-plot .ev-whisker { position: absolute; margin: 0; transform: translateX(-50%); color: var(--ev-fg-muted); }
.ev-scatter-plot .ev-whisker[data-active=true] { color: var(--ev-chart-1); }
.ev-scatter-point {
  position: absolute; transform: translate(-50%, 50%); display: grid; place-items: center;
  width: 32px; height: 32px; cursor: pointer; padding: 0; border: 0; border-radius: 50%;
  background: transparent; color: var(--ev-chart-1);
}
.ev-scatter-point::before { content: ""; display: block; border-radius: 50%; width: 10px; height: 10px; background: currentColor; }
.ev-scatter-point[aria-pressed=true]::before { outline: 2px solid var(--ev-fg); outline-offset: 3px; }
.ev-scatter-point:focus-visible { z-index: 1; }
@media (forced-colors: active) {
  .ev-scatter-point::before, .ev-whisker, .ev-whisker::before, .ev-whisker::after, .ev-solid-dot {
    forced-color-adjust: none; background: CanvasText;
  }
  .ev-range-row rect, .ev-range-row circle:last-child { fill: CanvasText; }
  .ev-range-row line, .ev-range-row circle:first-of-type { stroke: CanvasText; }
}
`
