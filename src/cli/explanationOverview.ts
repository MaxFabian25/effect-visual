import { describeAllowances } from "../core/explanation.js"
import {
  AmountsFigureSchema,
  DrawingFigureSchema,
  FitFigureSchema,
  LayersFigureSchema,
  StepsFigureSchema,
  TimelineFigureSchema,
  ViewsFigureSchema
} from "../schema/explanation.js"

/** What `effect-visual schema` says about an explanation. The figures are complete, so an author can copy one. */
export const EXPLANATION_OVERVIEW = {
  usage:
    "A page that explains a pull request by its idea and its outcome. Supply { explanation: {...} } instead of a document. `effect-visual pr` writes a starter with the source filled in.",
  title: "Names the subject.",
  lead: "The answer in one or two sentences.",
  source:
    "Filled in by `effect-visual pr`: { _tag: PullRequest, repo, number, url, state: open | merged | closed, date: YYYY-MM-DD, changed } or { _tag: Branch, branch, base, date, changed }. changed counts added and deleted lines: { core, tests, mechanical }.",
  sections:
    "One or more { heading, text, figure?, caption? }. At least one has a figure. A blank line in the text starts a new paragraph. The caption says what the marks mean and where the facts come from.",
  limits:
    "One or more { claim, text }: what the change doesn't do, or where it can still go wrong. Name every one that could change the reader's decision.",
  evidence:
    "Optional. What has been observed so far, and what is only expected. It stands in the footer.",
  length: `By changed.core. ${describeAllowances()} Every other word on the page counts, also in figures and the source. Limits and evidence don't count, neither as words nor as a section.`,
  writing:
    "Put `backticks` around code names and measured values to set them in Geist Mono. Set mark: true on the one thing to look at. It is drawn in blue and means the same in every figure.",
  figures: {
    Fit: {
      question: "Do two parts belong together?",
      rules:
        "1 to 4 states and up to 3 versions. The page draws one edge per version and says whether the halves fit. newest is the version in blue.",
      example: FitFigureSchema.make({
        left: "Client",
        right: "Server",
        newest: "v2",
        states: [
          {
            when: "09:19",
            note: "installed",
            left: { name: "Orders", version: "v1" },
            right: { name: "answers", version: "v1" }
          },
          {
            when: "09:42",
            note: "client released",
            left: { name: "Orders", version: "v2" },
            right: { name: "answers", version: "v1" }
          }
        ]
      })
    },
    Steps: {
      question: "In which order does it happen, and where does it stop?",
      rules:
        "1 to 3 rows of 2 to 5 steps. stop.after counts steps from 1, and the steps after it are drawn as not reached.",
      example: StepsFigureSchema.make({
        rows: [
          {
            label: "Before",
            steps: [
              { text: "Change the folders", mark: true },
              { text: "Check the files" },
              { text: "Install" }
            ],
            stop: { after: 2, text: "stops, folders changed" }
          },
          {
            label: "Now",
            steps: [
              { text: "Check the files" },
              { text: "Change the folders", mark: true },
              { text: "Install" }
            ],
            stop: { after: 1, text: "stops, folders unchanged" }
          }
        ]
      })
    },
    Timeline: {
      question: "When does each thing happen, and in how many places?",
      rules:
        'With unit "clock", write times as "09:49". With any other unit, write numbers. Up to 6 ticks and 3 panels, with 1 to 6 lanes each. moment draws the line that decides, and gap shades a stretch and says how long it is. A span that reaches the end of the scale is drawn open, because it goes on.',
      example: TimelineFigureSchema.make({
        unit: "ms",
        from: 0,
        to: 2000,
        ticks: [0, 500, 1000, 1500],
        moment: { at: 810, text: "the page has the error" },
        panels: [
          {
            label: "Before",
            lanes: [
              {
                name: "Orders request",
                spans: [{ from: 0, to: 600, text: "fails" }]
              },
              {
                name: "Stock request",
                spans: [
                  { from: 0, to: 1900, text: "keeps running", mark: true }
                ]
              }
            ],
            gap: { from: 810, to: 1900 }
          }
        ]
      })
    },
    Amounts: {
      question: "How much is it, and is that too much?",
      rules:
        "2 to 6 rows, drawn from zero, with at least one value above zero. limit draws a line across them.",
      example: AmountsFigureSchema.make({
        unit: "kB",
        rows: [
          { label: "Page", note: "before", value: 614, mark: true },
          { label: "Page", note: "now", value: 527 }
        ],
        limit: { value: 580, text: "warns above" }
      })
    },
    Layers: {
      question: "What is it made of, and how do the parts connect?",
      rules:
        "2 to 6 layers from top to bottom, with 1 to 5 parts each. passes names what goes down to the next layer.",
      example: LayersFigureSchema.make({
        layers: [
          {
            name: "Browser",
            parts: [{ text: "Order form" }],
            passes: "the order as JSON"
          },
          {
            name: "Server",
            parts: [{ text: "Price check", mark: true }, { text: "Receipts" }]
          }
        ]
      })
    },
    Views: {
      question: "What does a person see?",
      rules:
        "1 to 3 views, beside each other or stacked. A view has 1 to 14 lines of output, or { label, image, alt } with a PNG, JPEG or WebP file of up to 2 MB. Its path starts from the folder of the input.",
      example: ViewsFigureSchema.make({
        arrange: "stacked",
        views: [
          {
            label: "Now",
            lines: [
              { text: "$ shop update" },
              { text: "waiting for the server half", mark: true }
            ]
          }
        ]
      })
    },
    Drawing: {
      question: "What does the thing itself look like?",
      rules:
        "For a change that no other figure can show. 1 to 3 frames, all with one height from 80 to 400 units. A drawing works as in a Figure block, 320 units wide, but without numbered notes.",
      example: DrawingFigureSchema.make({
        height: 100,
        frames: [
          {
            label: "After",
            drawing: {
              alt: "The tank is full.",
              paths: [
                { d: "M80 20H220V90H80Z", stroke: "accent", fill: "tint" },
                { d: "M80 10V90H220V10" }
              ],
              labels: [{ x: 150, y: 60, text: "2 litres", anchor: "middle" }]
            }
          }
        ]
      })
    }
  }
}
