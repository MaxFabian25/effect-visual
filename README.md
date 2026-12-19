# effect-visual

Turn one JSON document into a visual explanation for T3 or a saved HTML file. The data, controls, runtime, Latin Geist and Geist Mono fonts, and their font licenses travel with the file. A separate workbench supports interactive code review.

## Stack

- **Runtime & bundler**: Bun 1.4.5
- **Core**: Effect 4
- **UI & theme**: `effect/ui`, `effect-ui-extra` (WCAG-audited OKLCH presets `nova`, `vega`, `maia`, and spring motion)
- **Tooling**: TypeScript 7 (`strict`, `exactOptionalPropertyTypes`), `effect-config`, `effect-tsgo` (`tsc` + `oxlint --type-aware`), `bun fmt`, `effect-doctor`

## An explanation you can print

Open [the worked example](examples/derivation.json) and follow how two strips of area 3x leave a 3 by 3 gap. The equation beside each drawing accounts for the change. Every drawing and explanation is visible at once.

```bash
bun install --frozen-lockfile
bun src/cli/index.ts compile --input examples/derivation.json --mode standalone --output square.html --check
```

Use a `Figure` for an annotated cutaway, a sequence of pictures, a series of snapshots, two alternatives, an overview with a close-up or a worked derivation. Use measured charts for data and add interactive blocks for follow-up questions.

- Set `title`, optional `subtitle`, `layout`, `height` and an ordered array of `frames`. The `sequence` layout pairs each drawing with its explanation. The `parallel` layout aligns two views and stacks them in reading order in a narrow pane.
- Each frame needs a `label`, a `caption` and a `drawing` or `equation`. Supply both to show the reason for a calculation. Equations display as plain text in Geist Mono.
- A drawing has an `alt` description and one or more `paths`. Each `d` contains SVG path data in a 320-unit-wide view with the shared height (80 to 400 units). Keep the origin, scale and units the same across comparisons. Call out any magnification. Set `stroke` and `fill` to `ink`, `muted`, `accent`, `ok`, `warn`, `paper`, `tint` or `none`. Paths default to a 1.5-unit ink stroke and no fill. Set `width` between 0.5 and 12 and `dash: true` for dashed lines.
- Place `labels` at `x` and baseline `y`, with `text` and an optional `anchor` of `start`, `middle` or `end`. Add `notes` with `x`, `y`, `label` and `text` for numbered markers tied to a visible list. Leave room for each marker's 10-unit radius.

Run `check --browser` on both outputs. It checks mounted frames against the spec and tests visibility, clipping and label overlap. Read the page without touching any controls. Check the artwork, labels, assumptions, calculations and print preview yourself.

## Try a comparison

Save this example as `example.json`. Both days together have enough hours. Which day falls short when you move only one hour?

```json
{
  "title": "Can both days get four hours?",
  "context": {
    "source": "Fictional schedule",
    "date": "16 December 2026",
    "conclusion": "Yes. Moving one hour leaves Monday at three hours. Moving two gives both days four hours.",
    "limits": "The same person can work either day."
  },
  "blocks": [
    {
      "_tag": "Playground",
      "title": "Try a different split",
      "controls": [
        {
          "_tag": "Select",
          "id": "move",
          "value": 2,
          "label": "Tuesday to Monday",
          "display": "radio",
          "options": [
            { "label": "0 h", "value": 0 },
            { "label": "1 h", "value": 1 },
            { "label": "2 h", "value": 2 }
          ]
        }
      ],
      "outputs": [
        {
          "id": "gap",
          "label": "Monday needs",
          "expr": "2 - move",
          "unit": "h"
        }
      ],
      "feedback": [
        { "when": "gap == 2", "text": "Tuesday has two hours to spare." },
        { "when": "gap == 1", "text": "Monday still falls one hour short." },
        { "when": "gap == 0", "text": "Both days have four hours." }
      ],
      "chart": {
        "chartType": "hbar",
        "ariaLabel": "Hours per day before and after the move",
        "unit": "h",
        "categories": ["Mon", "Tue"],
        "series": [
          { "name": "Original", "values": [2, 6] },
          { "name": "Trial", "values": ["2 + move", "6 - move"] }
        ],
        "referenceLine": { "label": "Daily minimum", "value": 4 }
      }
    }
  ]
}
```

```bash
bun install --frozen-lockfile
bun src/cli/index.ts compile --input example.json --mode t3 --output inline.html --check
bun src/cli/index.ts compile --input example.json --mode standalone --output report.html --check
bun src/cli/index.ts check --browser inline.html report.html
```

- **Reading order.** Use the title for the question. Optional `context` requires all four nonblank fields above and a visible title. The inline view leads with the finding on a transparent surface. A saved page gives the question more space and adds appearance settings at the end. Dates, sources and claims come from the author.
- **Choices.** A `Select` defaults to a dropdown. Use `display: "radio"` for a few visible alternatives. Each matching `feedback` condition contributes text in order. Conditions and chart values can use controls and named outputs. Reset restores the initial inputs.
- **Comparison.** A horizontal bar chart puts two series side by side on one scale. Select a row to compare it with the reference. Other plots have a keyboard inspection menu. Open **Data table** for the underlying values. For a short series, absent entries read “No value”. If a linked calculation fails, fix the expression before sharing.
- **Verification.** `--check` runs static checks. `check --browser` needs `agent-browser` with a working browser. It inspects the initial render at 390 and 728 CSS pixels in light and dark mode, then samples available choices and checks again. It checks page overflow, text size, contrast, elapsed time spacing and chart evidence inside nested scroll or clip regions. A dense chart can fail even when the page fits. Try fewer categories or horizontal bars with shorter labels.

Open both files and try 1 h, 2 h and Reset. Check that the fixed column, daily minimum and units stay visible. A passing audit covers the sampled geometry and selected structural checks. Authors still need to check changed states, the meaning of the evidence, and accessibility with their readers.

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
7. `Stepper` shows all steps, code and callouts in order. Select a heading to mark your place.
8. `Panel` — Structured prose, badges, code block, callout, and interactive checklist.
9. `PrWorkbench` — Interactive PR review workbench with file import graph, core/tests/mechanical filters, split/unified diffs, and inline review comments.
10. [Rates](examples/rates.json) shows the numerator and denominator of each proportion. Set `pool: true` only for disjoint groups measuring the same thing. The combined rate uses the sums of both counts.
11. [Scatter](examples/scatter.json) places observations on two numeric axes. Name the meaning of any uncertainty interval in `intervalLabel`.
12. [Connected](examples/connected.json) joins paired observations on a common scale.
13. [Requests](examples/requests.json) places requests on one clock. Select one to inspect overlaps.
14. [Linked](examples/linked.json) highlights the same record across several metrics. Use a distinct ID for each record.
15. [Illustration](examples/illustration.json) follows content through repositories, files, screens and databases.
16. [Flow](examples/flow.json) shows how a quantity splits between sources and destinations in a two-column Sankey diagram.
17. [Map](examples/map.json) plots latitude and longitude against optional local outlines.
18. [Variants](examples/variants.json) compares editable interface proposals. Select a preview to change its text, layout or emphasis.
19. [Simulation](examples/simulation.json) lets you rotate and tilt a 3D view and scrub through circular orbits or motion with constant acceleration.
20. [Figure](examples/derivation.json) pairs drawings, equations and text in a continuous explanation.

## Check the conclusion

The [delivery example](examples/accuracy.json) uses percentages on a 0 to 100 scale. Moving from 80% to 90% adds 10 percentage points. Set `showRelativeChange: true` for the additional 12.5% increase relative to 80%. Set `higherIsBetter` only when the direction has a known meaning. Use `xScale: "time"` on a line, area or sparkline for increasing calendar dates in YYYY-MM-DD format. A `null` breaks the line. A measured zero stays on it.

In the [workweek](examples/workweek.json), change the daily minimum from four hours to five. A `Playground` with a `decision` evaluates each preset against the same remaining inputs. It picks the lowest cost that meets the target within budget, breaking ties by higher result. If the goal is out of reach, it maximizes the result within budget, breaking ties by lower cost. The next plan, a possible change in the named `Select` assumption and the minimum extra budget all refer to the listed presets. Include a separate bound when claiming an optimum beyond them.

Use whole units such as cents for exact budgets. When a value or its limit is fractional, the ranking treats a difference within `Number.EPSILON` times the magnitude of the limit as a tie at that boundary. This keeps a calculation like `0.1 + 0.2` within a budget of `0.3`.

**Copy current scenario** gives the reader plain text to paste with a follow-up question. Selections and edits live in the open page. Copy uses the browser clipboard on request and offers selectable text if the host denies access.

## Verification

```bash
bun run verify
```

Runs `typecheck`, `lint`, `format:check`, the Vitest tests (`bun run test`), `effect-doctor --strict .`, and the planted-error lint gate (`bun run verify:faults`).
