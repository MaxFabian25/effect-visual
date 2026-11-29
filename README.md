# effect-visual

Effect 4 + `@effect/ui` visual comprehension engine and interactive PR workbench compiler that emits self-contained, WCAG-audited HTML5 visuals with zero external runtime dependencies.

## Stack

- **Runtime & bundler**: Bun 1.4.5
- **Core**: Effect 4 (`effect@4.1.6`)
- **UI & theme**: `@effect/ui`, `@effect/ui-kit`, `effect-ui-extra` (WCAG-audited OKLCH presets `nova`, `vega`, `maia`, and spring motion)
- **Tooling**: TypeScript 7 (`strict`, `exactOptionalPropertyTypes`), `effect-config`, `effect-tsgo` (`tsc` + `oxlint --type-aware`), `oxfmt`, `effect-doctor`

## CLI

```bash
# Compile a JSON visual spec into a self-contained HTML file
effect-visual compile --input spec.json --output out.html [--style nova|vega|maia] [--mode t3|standalone] [--title "..."] [--check]

# Build a PR workbench spec (and optionally compile it) from GitHub or a local branch
effect-visual pr --pr 123 --repo owner/repo --out-spec pr.json --compile pr.html
effect-visual pr --local --base origin/main --out-spec local.json --compile local.html

# Audit compiled HTML files (static checks + optional headless browser checks)
effect-visual check out.html [--browser]

# Print the supported JSON document schema and block kinds
effect-visual schema
```

## Supported `VisualBlock` `_tag` kinds

1. `Graph` — Directed node/edge architecture or dependency graph with pan/zoom and blast-radius focus.
2. `Sequence` — Actor-to-actor sequence diagram (`sync`, `async`, `return`, `self`, `note`).
3. `Fsm` — Interactive finite state machine simulator with guards, actions, and transition trace.
4. `Chart` — Data chart (`bar`, `hbar`, `grouped`, `stacked`, `line`, `area`, `waterfall`, `sparkline`).
5. `Playground` — Interactive parameter playground (`Range`, `Toggle`, `Select` controls), formula outputs, and linked chart.
6. `Compare` — Before/after metric comparison in side-by-side or overlay view.
7. `Stepper` — Step-by-step code walkthrough with syntax highlighting and callouts.
8. `Panel` — Structured prose, badges, code block, callout, and interactive checklist.
9. `PrWorkbench` — Interactive PR review workbench with file import graph, core/tests/mechanical filters, split/unified diffs, and inline review comments.

## Verification

```bash
bun run verify
```

Runs `typecheck`, `lint`, `format:check`, `bun test`, `effect-doctor --strict .`, and the planted-error lint gate (`bun run verify:faults`).
