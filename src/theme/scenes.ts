export const sceneStyles = `
.ev-scene-list { font-size: 14px; }
.ev-scene-list > :is(button, div) {
  display: grid; width: 100%; gap: 10px; align-items: center;
  grid-template-columns: auto minmax(0, 1fr) fit-content(65%);
  padding: 8px 4px; min-height: 44px; border: 0; border-top: 1px solid var(--ev-hairline);
  background: none; color: var(--ev-fg); font: inherit; text-align: start;
}
.ev-scene-list button { cursor: pointer; }
.ev-scene-list button:hover { background: var(--ev-code-bg); }
.ev-scene-list button[aria-pressed="true"] { background: var(--ev-accent-tint); }
.ev-scene-list button[aria-pressed="true"] > span:nth-child(2) { font-weight: 650; }
.ev-scene-list .ev-mono { font-size: 13px; font-variant-numeric: tabular-nums; text-align: end; }
.ev-scene-key { display: block; width: 10px; height: 10px; }
.ev-scene-note { margin: 12px 0 0; font-size: 14px; }
.ev-simulation { display: block; width: min(100%, 560px); margin: 8px auto; }
.ev-motion-controls { grid-template-columns: auto repeat(3, minmax(0, 1fr)); }
@container (max-width: 610px) {
  .ev-motion-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 280px) {
  .ev-motion-controls { grid-template-columns: minmax(0, 1fr); }
}
.ev-map {
  position: relative; margin-block-start: 14px; background: var(--ev-accent-tint);
  background-image: linear-gradient(var(--ev-hairline) 1px, transparent 1px),
    linear-gradient(90deg, var(--ev-hairline) 1px, transparent 1px);
  background-size: 10% 16.6667%;
}
.ev-map svg { display: block; width: 100%; }
.ev-map-pin {
  display: grid; place-items: center; position: absolute; transform: translate(-50%, -50%);
  border: 2px solid currentColor; border-radius: 50%; width: 32px; height: 32px;
  cursor: pointer; color: var(--ev-fg); background: var(--ev-raised);
  padding: 0; font: 600 13px var(--ev-font-mono);
}
.ev-map-pin[aria-pressed="true"] { z-index: 1; background: var(--ev-accent); color: var(--ev-accent-fg); }
@media (pointer: coarse) { .ev-root .ev-map-pin { width: 44px; height: 44px; } }
.ev-map-pin:is(:focus-visible, :hover) { z-index: 2; }
.ev-root .ev-map-pin:focus-visible { outline-offset: 3px; }
.ev-map-caption { margin: 6px 0; font-size: 13px; color: var(--ev-fg-muted); }
.ev-place-detail { grid-column: 2 / -1; margin-block-start: -8px; text-wrap: pretty; }
.ev-flow { display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(0, 2.2fr) minmax(0, 1fr); }
.ev-flow svg { width: 100%; height: 100%; min-height: 0; }
.ev-flow > div { position: relative; font-size: .8125rem; line-height: 1.4; }
.ev-flow > div:first-child { text-align: end; }
.ev-flow > div > div { position: absolute; width: 100%; transform: translateY(-50%); }
.ev-flow .ev-mono { display: block; }
.ev-flow path { cursor: pointer; transition: opacity var(--ev-dur-fast) var(--ev-ease-out); }
.ev-drawing {
  display: grid; gap: 24px; list-style: none; padding: 0; margin: 16px 0 0;
  grid-template-columns: minmax(0, 1fr);
}
.ev-drawing li { position: relative; min-width: 0; break-inside: avoid; }
.ev-drawing button {
  position: relative; display: flex; flex-direction: column; gap: 19px;
  width: 100%; padding: 4px; appearance: none; border: 0; background: none; cursor: pointer;
  color: var(--ev-fg); text-align: start; font: inherit; font-size: 14px;
}
.ev-drawing li + li button::before {
  position: absolute; content: "↓"; font: 20px var(--ev-font-sans);
  inset-inline-start: calc(50% - 8px); inset-block-start: -24px; color: var(--ev-fg-muted);
}
.ev-drawing p { font-size: 14px; margin: 4px 4px 0; text-wrap: pretty; }
.ev-drawing strong { overflow-wrap: anywhere; max-width: 100%; }
.ev-object {
  --edge: var(--ev-fg-muted); --paper: var(--ev-raised);
  position: relative; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; width: 100%;
  padding: 10px 8px; background: var(--paper); border: 1.5px solid var(--edge);
  font: 12px/1.6 var(--ev-font-mono); white-space: pre-wrap;
}
.ev-drawing button[aria-pressed="true"] { color: var(--ev-accent-text); }
.ev-drawing button[aria-pressed="true"] strong { text-decoration: underline; text-underline-offset: 4px; }
.ev-drawing button:is(:hover, [aria-pressed="true"]) .ev-object {
  --edge: var(--ev-accent-text); --paper: var(--ev-accent-tint);
}
.ev-object-repository::before {
  content: ""; position: absolute; width: 44%; height: 9px; top: -10px; left: -1.5px;
  background: var(--paper); border: 1.5px solid var(--edge); border-bottom: 0;
  transform: skewX(30deg); transform-origin: bottom left; margin-left: 5px;
}
.ev-object-repository span { border-inline-start: 1px solid var(--edge); padding-inline-start: 8px; }
.ev-object-file { padding-block-start: 18px; clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%); }
.ev-object-file::before {
  content: ""; position: absolute; top: -1.5px; right: -1.5px; width: 15px; height: 15px;
  border: 1.5px solid var(--edge); background: linear-gradient(45deg, transparent 44%, var(--edge) 45% 55%, transparent 56%);
}
.ev-object-screen { font: 14px/1.5 var(--ev-font-sans); padding-block-start: 24px; }
.ev-object-screen::before {
  content: "•••"; position: absolute; inset: 0 0 auto; padding-inline-start: 6px;
  font: 13px/15px var(--ev-font-mono); border-bottom: 1px solid var(--edge); color: var(--edge);
}
.ev-object-screen span:first-child { font-weight: 600; }
.ev-object-database { padding-block: 14px 10px; border-block-width: 0; border-radius: 0 0 50% 50% / 0 0 8px 8px; border-bottom-width: 1.5px; }
.ev-object-database::before {
  content: ""; position: absolute; inset: -8px -1.5px auto; height: 16px;
  border: 1.5px solid var(--edge); border-radius: 50%; background: var(--paper);
}
.ev-object-database span + span { border-block-start: 1px solid var(--ev-border-strong); }
@container (min-width: 620px) {
  .ev-drawing:not(.ev-drawing-long) {
    grid-auto-flow: column; grid-template-columns: none; grid-auto-columns: minmax(0, 1fr);
    grid-template-rows: auto auto; row-gap: 4px;
  }
  .ev-drawing:not(.ev-drawing-long) li {
    display: grid; grid-row: 1 / -1; grid-template-rows: subgrid;
  }
  .ev-drawing:not(.ev-drawing-long) li + li button::before {
    content: "→"; inset-inline-start: -21px; inset-block-start: 53%;
  }
  .ev-drawing-long li {
    display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    align-items: center; gap: 20px;
  }
}
`
