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
.ev-flow { display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(0, 2.2fr) minmax(0, 1fr); }
.ev-flow svg { width: 100%; height: 100%; min-height: 0; }
.ev-flow > div { position: relative; font-size: .8125rem; line-height: 1.4; }
.ev-flow > div:first-child { text-align: end; }
.ev-flow > div > div { position: absolute; width: 100%; transform: translateY(-50%); }
.ev-flow .ev-mono { display: block; }
.ev-flow path { cursor: pointer; transition: opacity var(--ev-dur-fast) var(--ev-ease-out); }
.ev-drawing { display: flex; flex-direction: column; gap: 18px 30px; margin-block-start: 16px; }
.ev-drawing button {
  position: relative; display: flex; flex-direction: column; gap: 19px;
  padding: 4px; appearance: none; border: 0; background: none; cursor: pointer;
  color: var(--ev-fg); text-align: start; font: inherit; font-size: 14px;
}
.ev-drawing button:not(:first-child)::before {
  position: absolute; content: "↓"; font: 20px var(--ev-font-sans);
  inset-inline-start: 50%; inset-block-start: -22px; color: var(--ev-fg-muted);
}
.ev-drawing > p {
  margin: -12px 0 0; padding: 0 4px 8px; font-size: 14px;
}
.ev-drawing > p strong { margin-inline-end: 6px; }
.ev-object {
  --edge: var(--ev-fg-muted); --paper: var(--ev-raised);
  position: relative; display: grid; align-content: start; width: 100%;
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
  .ev-drawing:not(.ev-drawing-long) { flex-flow: row wrap; }
  .ev-drawing:not(.ev-drawing-long) button { flex: 1 1 0; }
  .ev-drawing:not(.ev-drawing-long) button:not(:first-child)::before {
    content: "→"; inset-inline-start: -25px; inset-block-start: 45%;
  }
  .ev-drawing:not(.ev-drawing-long) > p {
    order: 1; flex-basis: 100%; margin: 0; padding-block-start: 12px;
    border-block-start: 1px solid var(--ev-hairline);
  }
}
`
