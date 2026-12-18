export const figureStyles = `
.ev-frames { display: grid; gap: 24px; margin-block-start: 16px; }
.ev-frames figure { display: grid; align-content: start; gap: 16px; margin: 0; min-width: 0; }
.ev-frames svg { display: block; width: min(100%, 380px); margin-inline: auto; }
.ev-frames text { font-size: 14px; font-weight: 500; fill: var(--ev-fg); }
.ev-frames g text { font-family: var(--ev-font-mono); font-weight: 600; }
.ev-frames figcaption { min-width: 0; max-width: 62ch; }
.ev-frames h3 { margin: 0; font-size: 16px; line-height: 1.3; letter-spacing: -0.015em; }
.ev-frames p { margin: 6px 0 0; text-wrap: pretty; }
.ev-equation { font: 500 17px/1.5 var(--ev-font-mono); color: var(--ev-accent-text); white-space: pre-wrap; }
.ev-frames ol { margin: 14px 0 0; padding-inline-start: 2.5em; font-size: 14px; }
.ev-frames li { padding-inline-start: 4px; }
.ev-frames li + li { margin-block-start: 8px; }
.ev-frames li::marker { font: 600 14px var(--ev-font-mono); color: var(--ev-accent-text); }
.ev-frames strong { font-weight: 600; }
@container (min-width: 600px) {
  .ev-frames-parallel { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ev-frames-sequence figure:has(svg) { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; gap: 24px; }
}
@media print {
  .ev-panel:has(> .ev-frames), .ev-frames figure { break-inside: avoid; }
  .ev-frames-sequence { display: block; }
  .ev-frames-sequence figure + figure { margin-block-start: 12px; }
  .ev-frames svg { max-width: 320px; }
}
`
