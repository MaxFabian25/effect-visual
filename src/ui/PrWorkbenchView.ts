import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"
import { fuzzyFilter } from "effect-ui-extra/widgets"
import { pairSplitRows, parseDiff } from "../core/diffParser.js"
import type { DiffRow, SplitDiffRow } from "../core/diffParser.js"
import { detectLangFromPath } from "../core/syntax.js"
import { GraphBlockSchema, PrWorkbenchBlockSchema } from "../schema/blocks.js"
import type {
  DiffComment,
  GraphBlock,
  PrFile,
  PrWorkbenchBlock
} from "../schema/blocks.js"
import { GraphView } from "./GraphView.js"
import { renderSyntaxTokens } from "./PanelView.js"

const parsedDiffCache = new Map<string, ReturnType<typeof parseDiff>>()

const getCachedParsedDiff = (
  file: PrFile,
  hideImports: boolean,
  hideWhitespace: boolean
): ReturnType<typeof parseDiff> => {
  const commentKey =
    file.comments !== undefined ? JSON.stringify(file.comments) : ""
  const cacheKey = `${file.filename}\u0000${hideImports ? "1" : "0"}${hideWhitespace ? "1" : "0"}\u0000${file.patch}\u0000${commentKey}`
  const hit = parsedDiffCache.get(cacheKey)
  if (hit !== undefined) return hit
  if (parsedDiffCache.size > 256) parsedDiffCache.clear()
  const computed = parseDiff(file.patch, {
    hideImports,
    hideWhitespace,
    ...(file.comments !== undefined ? { comments: file.comments } : {})
  })
  parsedDiffCache.set(cacheKey, computed)
  return computed
}

const CategoryFilterSchema = Schema.Literals([
  "all",
  "core",
  "tests",
  "mechanical"
])
type CategoryFilter = typeof CategoryFilterSchema.Type

const DiffViewModeSchema = Schema.Literals(["unified", "split"])

const PrWorkbenchPropsSchema = Schema.Struct({
  block: PrWorkbenchBlockSchema
})

const PrWorkbenchModelSchema = Schema.Struct({
  category: CategoryFilterSchema,
  query: Schema.String,
  view: DiffViewModeSchema,
  hideImports: Schema.Boolean,
  hideWhitespace: Schema.Boolean,
  openFiles: Schema.Array(Schema.String),
  reviewedFiles: Schema.Array(Schema.String),
  focusedIndex: Schema.Finite
})

const PrWorkbenchMessage = UiSchema.TaggedEnum({
  SetCategory: { category: CategoryFilterSchema },
  SetQuery: { query: Schema.String },
  SetView: { view: DiffViewModeSchema },
  ToggleHideImports: {},
  ToggleHideWhitespace: {},
  ToggleFile: { filename: Schema.String },
  ToggleReviewed: { filename: Schema.String },
  FocusNext: {},
  FocusPrev: {}
})

const isSafeHttpUrl = (url: string | undefined): url is string =>
  url !== undefined && (url.startsWith("https://") || url.startsWith("http://"))

const filterFiles = (
  block: PrWorkbenchBlock,
  category: CategoryFilter,
  query: string
): ReadonlyArray<PrFile> => {
  const byCategory =
    category === "all"
      ? block.files
      : block.files.filter((f) => f.category === category)
  if (query.trim().length === 0) return byCategory
  return fuzzyFilter(
    byCategory,
    query,
    (f) => f.filename,
    (f) => [f.category, f.status, ...(f.note !== undefined ? [f.note] : [])]
  ).map((r) => r.item)
}

const toggleInList = (
  list: ReadonlyArray<string>,
  item: string
): ReadonlyArray<string> =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

const renderCommentRows = <M>(
  h: Html.H<M>,
  comments: ReadonlyArray<DiffComment> | undefined,
  colSpan: number
) => {
  if (comments === undefined || comments.length === 0) return []
  return comments.map((c) =>
    h.tr
      .class("ev-diff-comment")
      .children(
        h.td
          .attr("colspan", String(colSpan))
          .children(
            c.author !== undefined && h.strong(c.author),
            c.author !== undefined && ": ",
            c.text
          )
      )
  )
}

const renderUnplacedComments = <M>(
  h: Html.H<M>,
  comments: ReadonlyArray<DiffComment>,
  colSpan: number
) =>
  comments.length === 0
    ? []
    : [
        h.tr
          .class("ev-diff-hunk")
          .children(
            h.td
              .attr("colspan", String(colSpan))
              .children("Comments without a line in this diff")
          ),
        ...renderCommentRows(h, comments, colSpan)
      ]

const foldedText = (count: number) =>
  `… ${String(count)} import ${count === 1 ? "line" : "lines"} folded`

const renderUnifiedRows = <M>(
  h: Html.H<M>,
  rows: ReadonlyArray<DiffRow>,
  lang: string
) =>
  rows.flatMap((row) =>
    Match.value(row).pipe(
      Match.tagsExhaustive({
        Folded: (folded) => [
          h.tr
            .class("ev-diff-hunk")
            .children(
              h.td.attr("colspan", "3").children(foldedText(folded.count))
            )
        ],
        Line: (line) => {
          if (line.kind === "hunk" || line.kind === "meta") {
            return [
              h.tr
                .class("ev-diff-hunk")
                .children(h.td.attr("colspan", "3").children(line.text))
            ]
          }
          const rowCls =
            line.moved === true
              ? "ev-diff-moved"
              : Match.value(line.kind).pipe(
                  Match.when("add", () => "ev-diff-add"),
                  Match.when("del", () => "ev-diff-del"),
                  Match.when("ctx", () => false as const),
                  Match.exhaustive
                )
          const prefix = Match.value(line.kind).pipe(
            Match.when("add", () => "+"),
            Match.when("del", () => "-"),
            Match.when("ctx", () => " "),
            Match.exhaustive
          )
          return [
            h.tr
              .class(rowCls)
              .children(
                h.td
                  .class("ev-diff-ln")
                  .children(
                    line.oldLine !== undefined ? String(line.oldLine) : ""
                  ),
                h.td
                  .class("ev-diff-ln")
                  .children(
                    line.newLine !== undefined ? String(line.newLine) : ""
                  ),
                h.td.children(prefix, ...renderSyntaxTokens(h, line.text, lang))
              ),
            ...renderCommentRows(h, line.comments, 3)
          ]
        }
      })
    )
  )

const renderSplitRows = <M>(
  h: Html.H<M>,
  rows: ReadonlyArray<SplitDiffRow>,
  lang: string
) =>
  rows.flatMap((row) =>
    Match.value(row).pipe(
      Match.tagsExhaustive({
        Folded: (folded) => [
          h.tr
            .class("ev-diff-hunk")
            .children(
              h.td.attr("colspan", "4").children(foldedText(folded.count))
            )
        ],
        Hunk: (hunk) => [
          h.tr
            .class("ev-diff-hunk")
            .children(h.td.attr("colspan", "4").children(hunk.text))
        ],
        Meta: (meta) => [
          h.tr
            .class("ev-diff-hunk")
            .children(h.td.attr("colspan", "4").children(meta.text))
        ],
        Pair: (pair) => {
          const leftCls =
            pair.left.moved === true
              ? "ev-diff-moved"
              : pair.left.kind === "del"
                ? "ev-diff-del"
                : false
          const rightCls =
            pair.right.moved === true
              ? "ev-diff-moved"
              : pair.right.kind === "add"
                ? "ev-diff-add"
                : false
          const comments: Array<DiffComment> = [
            ...(pair.left.comments ?? []),
            ...(pair.right.comments ?? [])
          ]
          return [
            h.tr.children(
              h.td
                .class("ev-diff-ln", leftCls)
                .children(
                  pair.left.line !== undefined ? String(pair.left.line) : ""
                ),
              h.td
                .class("ev-diff-split-col", leftCls)
                .children(
                  pair.left.kind === "empty"
                    ? ""
                    : renderSyntaxTokens(h, pair.left.text, lang)
                ),
              h.td
                .class("ev-diff-ln", rightCls)
                .children(
                  pair.right.line !== undefined ? String(pair.right.line) : ""
                ),
              h.td
                .class("ev-diff-split-col", rightCls)
                .children(
                  pair.right.kind === "empty"
                    ? ""
                    : renderSyntaxTokens(h, pair.right.text, lang)
                )
            ),
            ...renderCommentRows(h, comments, 4)
          ]
        }
      })
    )
  )

const statusTone = (status: PrFile["status"]): string | false => {
  switch (status) {
    case "added":
      return "ev-badge-ok"
    case "removed":
      return "ev-badge-danger"
    case "renamed":
      return "ev-badge-warn"
    case "modified":
      return false
  }
}

const PrWorkbenchDef = Html.component({
  name: "PrWorkbenchView",
  props: PrWorkbenchPropsSchema,
  model: PrWorkbenchModelSchema,
  message: PrWorkbenchMessage
})

export const PrWorkbenchView = PrWorkbenchDef.make({
  init: ($) => ({
    category: "all",
    query: "",
    view: "unified",
    hideImports: false,
    hideWhitespace: false,
    openFiles: $.props.block.files
      .filter((f) => f.category === "core")
      .map((f) => f.filename),
    reviewedFiles: [],
    focusedIndex: -1
  }),
  update: {
    SetCategory: ($, { category }) => $.evolve({ category, focusedIndex: -1 }),
    SetQuery: ($, { query }) => $.evolve({ query, focusedIndex: -1 }),
    SetView: ($, { view }) => $.evolve({ view }),
    ToggleHideImports: ($) => $.evolve({ hideImports: (prev) => !prev }),
    ToggleHideWhitespace: ($) => $.evolve({ hideWhitespace: (prev) => !prev }),
    ToggleFile: ($, { filename }) =>
      $.evolve({ openFiles: (prev) => toggleInList(prev, filename) }),
    ToggleReviewed: ($, { filename }) =>
      $.evolve({ reviewedFiles: (prev) => toggleInList(prev, filename) }),
    FocusNext: ($) => {
      const visibleCount = filterFiles(
        $.props.block,
        $.model.category,
        $.model.query
      ).length
      if (visibleCount === 0) return $.model
      const next =
        $.model.focusedIndex < 0
          ? 0
          : Math.min(visibleCount - 1, $.model.focusedIndex + 1)
      return $.evolve({ focusedIndex: next })
    },
    FocusPrev: ($) => {
      const visibleCount = filterFiles(
        $.props.block,
        $.model.category,
        $.model.query
      ).length
      if (visibleCount === 0) return $.model
      const prev = $.model.focusedIndex <= 0 ? 0 : $.model.focusedIndex - 1
      return $.evolve({ focusedIndex: prev })
    }
  },
  view: (h, model) => {
    const { block } = h.props
    const totalFiles = block.files.length
    const totalAdditions = block.files.reduce((sum, f) => sum + f.additions, 0)
    const totalDeletions = block.files.reduce((sum, f) => sum + f.deletions, 0)
    const coreCount = block.files.filter((f) => f.category === "core").length
    const testsCount = block.files.filter((f) => f.category === "tests").length
    const mechCount = block.files.filter(
      (f) => f.category === "mechanical"
    ).length
    const visibleFiles = filterFiles(block, model.category, model.query)

    const prGraphBlock: GraphBlock | undefined =
      block.graph !== undefined &&
      block.graph.nodes.length >= 2 &&
      block.graph.edges.length >= 1
        ? GraphBlockSchema.make({
            title: "Change dependency map",
            ariaLabel: `${block.title} dependency graph`,
            nodes: block.graph.nodes,
            edges: block.graph.edges
          })
        : undefined

    const categories: ReadonlyArray<{
      readonly id: CategoryFilter
      readonly label: string
    }> = [
      { id: "all", label: `All (${String(totalFiles)})` },
      { id: "core", label: `Core (${String(coreCount)})` },
      { id: "tests", label: `Tests (${String(testsCount)})` },
      { id: "mechanical", label: `Mechanical (${String(mechCount)})` }
    ]

    return h.div
      .attr("style", "display: flex; flex-direction: column; gap: 12px")
      .on("keydown", ({ key, editable, ctrl, meta, alt }) => {
        if (editable || ctrl || meta || alt) return undefined
        if (key === "j") return PrWorkbenchMessage.FocusNext()
        if (key === "k") return PrWorkbenchMessage.FocusPrev()
        return undefined
      })
      .children(
        h.section.class("ev-panel").children(
          h.div.class("ev-panel-head").children(
            h.div.children(
              h.h2.class("ev-title").children(block.title),
              block.subtitle !== undefined &&
                h.p.class("ev-sub").children(block.subtitle),
              (block.author !== undefined || block.branch !== undefined) &&
                h.div
                  .class("ev-badges")
                  .attr("style", "margin-top: 8px")
                  .children(
                    block.author !== undefined &&
                      h.span.class("ev-badge").children(`@${block.author}`),
                    block.branch !== undefined &&
                      h.span.class("ev-badge").children(block.branch)
                  )
            ),
            h.div.class("ev-badges").children(
              h.span
                .class("ev-badge")
                .children(
                  `${String(totalFiles)} ${totalFiles === 1 ? "file" : "files"}`
                ),
              h.span
                .class("ev-badge", "ev-badge-ok")
                .children(`+${String(totalAdditions)}`),
              h.span
                .class("ev-badge", "ev-badge-danger")
                .children(`-${String(totalDeletions)}`),
              isSafeHttpUrl(block.url) &&
                h.a
                  .class("ev-btn")
                  .attrs({
                    href: block.url,
                    target: "_blank",
                    rel: "noopener noreferrer"
                  })
                  .children("Open PR")
            )
          )
        ),
        block.summary !== undefined &&
          block.summary.length > 0 &&
          h.section
            .class("ev-panel")
            .children(
              h.h3.class("ev-title").children("Summary"),
              h.ul.children(...block.summary.map((item) => h.li.children(item)))
            ),
        prGraphBlock !== undefined &&
          GraphView(h, { key: "pr-graph", props: { block: prGraphBlock } }),
        h.div.class("ev-wb-bar").children(
          h.div.class("ev-toolbar-group").children(
            ...categories.map((cat) =>
              h.button
                .class("ev-chip")
                .attr("type", "button")
                .attr(
                  "aria-pressed",
                  model.category === cat.id ? "true" : "false"
                )
                .on(
                  "click",
                  PrWorkbenchMessage.SetCategory({ category: cat.id })
                )
                .children(cat.label)
            ),
            h.input
              .class("ev-search")
              .attrs({
                type: "search",
                "aria-label": "Filter files",
                placeholder: "Filter files..."
              })
              .value(model.query)
              .on("input", ({ value }) =>
                PrWorkbenchMessage.SetQuery({ query: value })
              )
          ),
          h.div.class("ev-toolbar-group").children(
            h.div.class("ev-seg").children(
              h.button
                .class("ev-btn")
                .attr("type", "button")
                .attr(
                  "aria-pressed",
                  model.view === "unified" ? "true" : "false"
                )
                .on("click", PrWorkbenchMessage.SetView({ view: "unified" }))
                .children("Unified"),
              h.button
                .class("ev-btn")
                .attr("type", "button")
                .attr("aria-pressed", model.view === "split" ? "true" : "false")
                .on("click", PrWorkbenchMessage.SetView({ view: "split" }))
                .children("Split")
            ),
            h.button
              .class("ev-chip")
              .attr("type", "button")
              .attr("aria-pressed", model.hideImports ? "true" : "false")
              .on("click", PrWorkbenchMessage.ToggleHideImports())
              .children("Hide imports"),
            h.button
              .class("ev-chip")
              .attr("type", "button")
              .attr("aria-pressed", model.hideWhitespace ? "true" : "false")
              .on("click", PrWorkbenchMessage.ToggleHideWhitespace())
              .children("Hide whitespace"),
            h.span
              .class("ev-badge", "ev-badge-accent")
              .children(
                `${String(model.reviewedFiles.length)} / ${String(totalFiles)} reviewed`
              )
          )
        ),
        ...visibleFiles.map((file, idx) => {
          const isOpen = model.openFiles.includes(file.filename)
          const isReviewed = model.reviewedFiles.includes(file.filename)
          const isFocused = idx === model.focusedIndex
          const lang = file.lang ?? detectLangFromPath(file.filename)
          const parsed = isOpen
            ? getCachedParsedDiff(file, model.hideImports, model.hideWhitespace)
            : undefined

          return h.article
            .key(file.filename)
            .class("ev-card")
            .attrs({
              "data-reviewed": String(isReviewed),
              "data-focused": String(isFocused)
            })
            .children(
              h.div.class("ev-card-head").children(
                h.div.class("ev-toolbar-group").children(
                  h.button
                    .class("ev-card-toggle")
                    .attrs({
                      type: "button",
                      "aria-expanded": isOpen ? "true" : "false"
                    })
                    .on(
                      "click",
                      PrWorkbenchMessage.ToggleFile({ filename: file.filename })
                    )
                    .children(
                      h.span
                        .attr("aria-hidden", "true")
                        .children(isOpen ? "▾" : "▸"),
                      file.filename
                    ),
                  h.span
                    .class("ev-badge", statusTone(file.status))
                    .children(file.status),
                  h.span.class("ev-badge").children(file.category),
                  h.span
                    .class("ev-badge", "ev-badge-ok")
                    .children(`+${String(file.additions)}`),
                  h.span
                    .class("ev-badge", "ev-badge-danger")
                    .children(`-${String(file.deletions)}`)
                ),
                h.label.class("ev-review-check").children(
                  h.input
                    .attrs({
                      type: "checkbox",
                      "aria-label": `Mark ${file.filename} as reviewed`
                    })
                    .checked(isReviewed)
                    .on(
                      "change",
                      PrWorkbenchMessage.ToggleReviewed({
                        filename: file.filename
                      })
                    ),
                  "Reviewed"
                )
              ),
              isOpen &&
                parsed !== undefined &&
                h.div
                  .class("ev-card-body")
                  .children(
                    file.note !== undefined &&
                      h.div.class("ev-callout").children(file.note),
                    h.div
                      .class("ev-diff-scroll")
                      .children(
                        h.table
                          .class("ev-diff-table")
                          .children(
                            h.tbody.children(
                              ...renderUnplacedComments(
                                h,
                                parsed.unplacedComments,
                                model.view === "split" ? 4 : 3
                              ),
                              ...(model.view === "split"
                                ? renderSplitRows(
                                    h,
                                    pairSplitRows(parsed.rows),
                                    lang
                                  )
                                : renderUnifiedRows(h, parsed.rows, lang))
                            )
                          )
                      )
                  )
            )
        }),
        block.checklist !== undefined &&
          block.checklist.length > 0 &&
          h.section.class("ev-panel").children(
            h.h3.class("ev-title").children("Reviewer checklist"),
            h.ul
              .class("ev-checklist")
              .attr("style", "margin-top: 10px")
              .children(
                ...block.checklist.map((item) =>
                  h.li.children(
                    h.label.children(
                      h.input.attr("type", "checkbox"),
                      h.span.children(item)
                    )
                  )
                )
              )
          )
      )
  }
})
