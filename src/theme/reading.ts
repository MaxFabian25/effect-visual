export const readingStyles = `
.ev-read-steps > section {
  border-inline-start: 2px solid var(--ev-hairline);
  padding: 0 0 20px 16px;
}
.ev-read-steps > section:last-child { padding-block-end: 0; }
.ev-read-steps h3 { margin: 0; font-size: 16px; }
.ev-read-steps button {
  border: 0; background: none; color: inherit; text-align: start;
  font: inherit; cursor: pointer; min-height: 44px; padding: 4px 0;
}
.ev-read-steps button:is(:hover, [aria-checked=true]) { color: var(--ev-accent-text); }
.ev-read-steps section:has([aria-checked=true]) { border-color: var(--ev-accent-text); }
.ev-read-steps p { margin: 0; max-width: 62ch; text-wrap: pretty; }
.ev-read-steps .ev-code { white-space: pre-wrap; overflow-wrap: anywhere; overflow: visible; }
.ev-read-steps :is(.ev-code, .ev-callout) { margin-block-start: 10px; }
.ev-sequence { --lanes: 48%; margin-block-start: 16px; }
.ev-actors {
  display: grid; width: var(--lanes); grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr);
  text-align: center; font-size: 13px;
}
@container (max-width: 440px) {
  .ev-sequence { --lanes: 53%; }
  .ev-actors { font-size: 12px; }
}
.ev-actors > div { padding: 0 2px 6px; }
.ev-actors span, .ev-route { display: block; color: var(--ev-fg-muted); font-size: 12px; }
.ev-message {
  display: grid; grid-template-columns: var(--lanes) minmax(0, 1fr); align-items: stretch;
  width: 100%; padding: 0; border: 0; border-block-start: 1px solid var(--ev-hairline);
  font: inherit; text-align: start; font-size: 14px; cursor: pointer; color: inherit; background: none;
}
.ev-message:hover { background: var(--ev-code-bg); }
.ev-message[aria-pressed=true] { background: var(--ev-accent-tint); }
.ev-message[aria-pressed=true] strong { text-decoration: underline; text-underline-offset: 3px; }
.ev-lanes { position: relative; }
.ev-lanes svg { position: absolute; inset: 0; }
.ev-message-body { padding: 10px 6px 10px 12px; text-wrap: pretty; }
.ev-route { margin-block: 2px; }
.ev-sequence-nav { font-size: 13px; display: flex; }
.ev-sequence-nav button:disabled { text-decoration: none; color: var(--ev-fg-muted); cursor: default; }
.ev-system .ev-fit svg { max-width: 100%; height: auto; }
.ev-fit text { font-size: max(13px, 12.75px * var(--ev-diagram-width) / 100cqi); }
.ev-system .ev-canvas:not(.ev-fit) { overflow: auto; max-height: 540px; }
.ev-system > .ev-toolbar { margin: 12px 0 0; }
@container (min-width: 620px) {
  .ev-alongside {
    display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0 16px;
    align-items: center;
  }
  .ev-alongside > :is(.ev-toolbar, .ev-panel-head) { grid-column: 1 / -1; }
  .ev-alongside .ev-canvas { margin: 0; padding: 0; }
}
.ev-guide { margin: 0; font-size: 14px; }
.ev-guide > div {
  display: grid; align-items: baseline; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: 12px; padding: 10px 0; border-block-start: 1px solid var(--ev-hairline);
}
.ev-guide :is(dd, p) { margin: 0; }
.ev-guide .ev-mono { font-size: 12px; }
.ev-guide dd > * + * { margin-block-start: 4px; }
.ev-node {
  font: inherit; font-weight: 650; color: inherit; padding: 0; text-align: start;
  background: none; border: 0; cursor: pointer;
}
.ev-node:hover, .ev-node[aria-pressed=true], .ev-guide [aria-current=true] strong {
  color: var(--ev-accent-text); text-decoration: underline; text-underline-offset: 3px;
}
.ev-transition {
  display: grid; grid-template-columns: auto minmax(0, 1fr);
  gap: 0 8px; align-items: baseline;
}
.ev-transition .ev-mono { color: var(--ev-accent-text); }
.ev-transition > :nth-child(3) { grid-column: 2; font-size: 13px; color: var(--ev-fg-muted); }
@media print {
  .ev-panel:has(> :is(.ev-sequence, .ev-drawing, .ev-map, .ev-guide, .ev-read-steps)) { break-inside: avoid; }
  .ev-read-steps > section, .ev-message, .ev-guide > div, .ev-scene-list > button, .ev-canvas { break-inside: avoid; }
  .ev-sequence-nav, .ev-system > .ev-toolbar { display: none; }
  .ev-system .ev-canvas { overflow: visible !important; max-height: none !important; }
  .ev-system .ev-canvas svg { max-width: 100%; height: auto; }
  .ev-system .ev-canvas g { opacity: 1; }
}
`
