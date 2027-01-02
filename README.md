# effect-visual

Turn one JSON document into a visual explanation for T3 or a saved HTML file. The data, controls, runtime, Latin Geist and Geist Mono fonts, and their font licenses travel with the file. A pull request gets a page of its own that explains the idea and the outcome.

## Stack

- **Runtime & bundler**: Bun 1.5.0
- **Core**: Effect 4
- **UI & theme**: `effect/ui`, `effect-ui-extra` (WCAG-audited OKLCH presets `nova`, `vega` and `maia`)
- **Tooling**: TypeScript 7 (`strict`, `exactOptionalPropertyTypes`), `effect-config`, `effect-tsgo` (`tsc` + `oxlint --type-aware`), `bun fmt`, `effect-doctor`

## Explain a pull request

A reader who reads no code can follow this page from top to bottom, without clicking anything. It is the default for a pull request.

```bash
bun install --frozen-lockfile
bun src/cli/index.ts pr --pr 123 --repo owner/repo --out-spec page.json
bun src/cli/index.ts compile --input page.json --output page.html --check
bun src/cli/index.ts check --browser page.html
```

1. `pr` writes a starter with the title and the facts of the pull request. It also prints how many sections and words the page may have, which depends on the changed lines of code. Tests, lockfiles and docs don't count. On the page, known limits and evidence are free. Use `--local` for a branch that has no pull request yet.
2. Write the `lead`, the `sections` and the `limits`. The starter doesn't compile before they are written.
3. `compile` makes one HTML file with its fonts and images inside. The page has no script, prints well and follows the reader's light or dark setting. Pass `--mode t3` to use the colours of T3.

Choose each figure by the question that the reader has. The page works out the positions, lengths and verdicts from the values that you write.

| Figure     | Question                                               |
| ---------- | ------------------------------------------------------ |
| `Fit`      | Do two parts belong together?                          |
| `Steps`    | In which order does it happen, and where does it stop? |
| `Timeline` | When does each thing happen, and in how many places?   |
| `Amounts`  | How much is it, and is that too much?                  |
| `Layers`   | What is it made of, and how do the parts connect?      |
| `Views`    | What does a person see, on a screen or in a terminal?  |
| `Drawing`  | What does the thing itself look like?                  |

`effect-visual schema explanation` prints the fields and an example of each figure. Two pull requests of this repository are explained as examples, [a small one](examples/explanation-small.json) and [a large one](examples/explanation-large.json).

The workbench shows every changed file with its diff, its imports and the review comments. Ask for it with `--workbench`:

```bash
bun src/cli/index.ts pr --pr 123 --repo owner/repo --workbench --out-spec pr.json --compile pr.html
```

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

Run `check --browser square.html`. It checks mounted frames against the spec and tests visibility, clipping and label overlap. Read the page without touching any controls. Check the artwork, labels, assumptions, calculations and print preview yourself.

## Show what changes the answer

Use a model for a worked comparison. Supply the facts once. The compiler builds the figures, equations, captions, and accessible descriptions, then checks the result as an ordinary document. For example, save this as `road.json`:

```json
{
  "model": {
    "_tag": "Braking",
    "startsKmh": [72, 90],
    "reactionS": 1,
    "brakingMps2": 10
  }
}
```

```bash
bun src/cli/index.ts compile --input road.json --mode standalone --output road.html --check
bun src/cli/index.ts check --browser road.html
```

At the same **place** on the road, one car stops and the other still travels at about 65 km/h. Change 90 to 81 and recompile. The speed at 40 m falls to 45 km/h. To see why, convert 81 km/h to 22.5 m/s. In the first second the car travels 22.5 m. After braking for another 17.5 m its speed is √(22.5² − 2 × 10 × 17.5) = 12.5 m/s.

Run `effect-visual schema` for the model names and fields. Each input has one top-level key, `model`. Use the specified units. Supply the style and destination as command options. The model supplies the title. For unrelated subjects, use an ordinary document with any combination of blocks.

| Model       | What to compare                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `Braking`   | Two starting speeds on the same road, with a fixed reaction time and constant deceleration.                                     |
| `Timeout`   | A lost request and a lost reply. Try a retry with a saved identifier, a new one, or no record.                                  |
| `Savings`   | Four annual deposits and one lump sum two years after the start. Compare the balances just before and after the fourth deposit. |
| `Lookup`    | A price query on a six-row fruit table, with and without a name index. Count table rows visited, excluding index work.          |
| `Wing`      | A level and a tilted thin, symmetric section in attached flow.                                                                  |
| `Gears`     | Two external gears of the same size, then the same driver with a different output gear.                                         |
| `Threshold` | Any two values against one inclusive minimum or maximum. Supply the question, source, date, limits, and one shared unit.        |

### Check a measured drawing

For a custom `Figure`, add a horizontal scale to the drawing and measure the edges of significant paths. For example, `"scale": { "left": 42, "right": 290, "min": 0, "max": 40, "unit": "m" }` maps 0 m and 40 m to drawing coordinates 42 and 290. Give the car path `"measure": { "name": "Bumper", "unit": "m", "right": 40 }`. For a braking strip from 20 m to 40 m, include `"left": 20` too. Measure the path itself, excluding stroke width. The exported `scale("m", 40, 42, 290)` helper provides the axis, a position function `x`, and the `end` and `span` measurements.

The HTML keeps the original model and its generated document. `check` builds the page again from that model and compares every byte, so a page that was edited afterwards, or built with another version, fails. Change the input and recompile instead. `compile --check` compares the generated document. The browser check reads measured path edges back in the declared unit. Both a bad formula and an inaccurate source can give internally consistent results. Check a second input against a separate calculation or a recorded state, and inspect any unmeasured geometry and free text yourself.

## Try a comparison

Save this example as `example.json`. Both days together have enough hours. Which day falls short when you move only one hour?

```json
{
  "title": "Four hours of work on each of two days",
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

- **Reading order.** Use the title for the subject. Optional `context` requires all four nonblank fields above and a visible title. The inline view leads with the finding on a transparent surface. A saved page gives the title more space and adds appearance settings at the end. Dates, sources and claims come from the author.
- **Choices.** A `Select` defaults to a dropdown. Use `display: "radio"` for a few visible alternatives. Each matching `feedback` condition contributes text in order. Conditions and chart values can use controls and named outputs. Reset restores the initial inputs.
- **Comparison.** A horizontal bar chart puts two series side by side on one scale. Select a row to compare it with the reference. Other plots have a keyboard inspection menu. Open **Data table** for the underlying values. For a short series, absent entries read “No value”. If a linked calculation fails, fix the expression before sharing.
- **Verification.** `--check` runs static checks. `check --browser` needs `agent-browser` with a working browser. It inspects the initial render at 390 and 728 CSS pixels in light and dark mode, then samples available choices and checks again. It checks page overflow, text size, contrast, elapsed time spacing and chart evidence inside nested scroll or clip regions. A dense chart can fail even when the page fits. Try fewer categories or horizontal bars with shorter labels.

Open both files and try 1 h, 2 h and Reset. Check that the fixed column, daily minimum and units stay visible. A passing audit covers the sampled geometry and selected structural checks. Authors still need to check changed states, the meaning of the evidence, and accessibility with their readers.

## CLI

```bash
# Compile a JSON input into a self-contained HTML file (an explanation takes no --style or --title)
effect-visual compile --input spec.json --output out.html [--style nova|vega|maia] [--mode t3|standalone] [--title "..."] [--check]

# Write a starter that explains a pull request or a local branch
effect-visual pr --pr 123 --repo owner/repo --out-spec page.json
effect-visual pr --local --base origin/main --out-spec page.json

# Build the interactive workbench instead, and optionally compile it
effect-visual pr --pr 123 --repo owner/repo --workbench --out-spec pr.json --compile pr.html

# Audit compiled HTML files (static checks + optional headless browser checks)
effect-visual check out.html [--browser]

# Run the browser check on one page, and save it at 390 and 728 px, in light and dark, and as a PDF
effect-visual check out.html --shots pictures

# Print the fields of an explanation, the models, the document schema and the block kinds, or one of these
effect-visual schema [explanation|model|document|blocks]
```

## Supported `VisualBlock` `_tag` kinds

1. `Graph` — Directed node/edge architecture or dependency graph with pan/zoom and blast-radius focus.
2. `Sequence` — Actor-to-actor sequence diagram (`sync`, `async`, `return`, `self`, `note`).
3. `Fsm` — Interactive finite state machine simulator with guards, actions, and transition trace.
4. `Chart` — Data chart (`bar`, `hbar`, `grouped`, `stacked`, `line`, `area`, `waterfall`, `sparkline`) with up to six series, because each needs a colour of its own. See [how a waterfall ends](#a-waterfall-draws-its-own-ending).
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
16. [Flow](examples/flow.json) shows how a quantity splits between sources and destinations in a two-column Sankey diagram, with up to six sources.
17. [Map](examples/map.json) plots latitude and longitude against optional local outlines.
18. [Variants](examples/variants.json) compares editable interface proposals. Select a preview to change its text, layout or emphasis.
19. [Simulation](examples/simulation.json) lets you rotate and tilt a 3D view and scrub through circular orbits or motion with constant acceleration.
20. [Figure](examples/derivation.json) pairs drawings, equations and text in a continuous explanation.

## A waterfall draws its own ending

Give a `waterfall` one series: the opening balance, then each change with its sign. The chart adds them up and draws the ending as a last bar from zero, so keep the final balance out of `categories` and `values`. State it as `ending` instead:

```json
{
  "_tag": "Chart",
  "title": "Cash from opening to closing balance",
  "ariaLabel": "Cash from opening to closing balance",
  "chartType": "waterfall",
  "categories": ["Opening", "Sales", "Rent"],
  "series": [{ "name": "Cash", "values": [100, 45, -18] }],
  "ending": { "label": "Closing", "value": 127 }
}
```

- **With `ending`**, compiling stops when the values don't add up to that balance. The `label` is optional, and the bar is called "End" without it. In a `Playground`, give the balance at the starting inputs, and the bar then follows the controls.
- **Without `ending`**, compiling prints the balance that the chart ends at, for you to compare. It stops when the last value is named "End" or is within 2% of the balance before it, because that value is probably the final balance and would count twice. If it is a real change, such as sales that double the balance, state the `ending` that includes it.

## Check the conclusion

The [delivery example](examples/accuracy.json) uses percentages on a 0 to 100 scale. Moving from 80% to 90% adds 10 percentage points. Set `showRelativeChange: true` for the additional 12.5% increase relative to 80%. Set `higherIsBetter` only when the direction has a known meaning. Use `xScale: "time"` on a line, area or sparkline for increasing calendar dates in YYYY-MM-DD format. A `null` breaks the line. A measured zero stays on it.

In the [workweek](examples/workweek.json), change the daily minimum from four hours to five. A `Playground` with a `decision` evaluates each preset against the same remaining inputs. It picks the lowest cost that meets the target within budget, breaking ties by higher result. If the goal is out of reach, it maximizes the result within budget, breaking ties by lower cost. The next plan, a possible change in the named `Select` assumption and the minimum extra budget all refer to the listed presets. Include a separate bound when claiming an optimum beyond them.

Use whole units such as cents for exact budgets. When a value or its limit is fractional, the ranking treats a difference within `Number.EPSILON` times the magnitude of the limit as a tie at that boundary. This keeps a calculation like `0.1 + 0.2` within a budget of `0.3`.

**Copy current scenario** gives the reader plain text to paste with a follow-up question. Selections and edits live in the open page. Copy uses the browser clipboard on request and offers selectable text if the host denies access.

## Verification

```bash
bun run verify
```

Runs `check` (types and lint in one pass), `ratchet` (a change may not add code outside Effect), `format:check`, the tests (`bun run test`) and `effect-doctor --strict .`.

Each test run keeps its temporary files in one folder, `ev-run-…`. That folder and any browser that the run left open are gone a few seconds after the run ends, also when it fails or is stopped. Only a hard kill of all its processes at once leaves the folder. A stop in the first moment of a run can leave an empty one.

After a change to the figures of an explanation, also run `bun run test:random -- 1 10`. It fills 10 pages with random words and values, opens them in a browser and names every label that can't be read. Each page has one figure of every kind except `Drawing`. Another first number gives other figures.
