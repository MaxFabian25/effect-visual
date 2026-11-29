# AGENTS.md — effect-visual

Repository: `MaxFabian25/effect-visual`.

## Stack & Conventions

- **Bun 1.4.5**, **Effect 4.1.6**, **TypeScript 7** (`strict`, `exactOptionalPropertyTypes`), **`@effect/ui`**, **`effect-ui-extra`**, **`effect-config`**. Read `node_modules/effect/AGENTS.md` and `node_modules/@effect/ui/AGENTS.md` before writing Effect or Effect UI code.
- **Formatting**: `oxfmt` (no semicolons, no trailing commas).
- **Imports**: Always use `.js` extensions for relative imports and top-level `import type` for type-only imports.
- **Schema decoding**: Always pass `{ onExcessProperty: "error" }` to `Schema.decodeUnknown*` (enforced by `effect-tsgo oxlint` and verified by `scripts/verify-faults.ts`).
- **Errors**: Use typed `Schema.TaggedError` classes from `src/errors.ts` (`SpecDecodeError`, `CompileError`, `CheckFailureError`, `PrSourceError`, `CliUsageError`).

## Architecture

- `src/schema/` — Strict Effect 4 schemas for `VisualDocument` and all 9 `VisualBlock` `_tag` kinds (`Graph`, `Sequence`, `Fsm`, `Chart`, `Playground`, `Compare`, `Stepper`, `Panel`, `PrWorkbench`).
- `src/theme/styles.ts` — WCAG-audited OKLCH stylesheets (`nova`, `vega`, `maia`) and spring curves from `effect-ui-extra`.
- `src/core/` — Pure engines: `diffParser.ts`, `expr.ts`, `graphLayout.ts`, `prExtractor.ts`, `syntax.ts`.
- `src/ui/` & `src/client/entry.ts` — Browser client renderer bundled via `Bun.build` into an inline IIFE.
- `src/compiler/` — `build.ts` (self-contained HTML5 compiler), `check.ts` (static + browser audit), `prLoader.ts` (GitHub `gh api` + local `git diff` loader).
- `src/cli/index.ts` — `effect-visual` CLI (`compile`, `pr`, `check`, `schema`).
- `scripts/verify-faults.ts` — Planted-error lint gate verifying `effect-tsgo oxlint --type-aware` catches 3/3 injected violations.

## Verification

Run the full verification gate before finishing:

```bash
bun run verify
```

Individual commands: `bun run format`, `bun run typecheck`, `bun run lint`, `bun test`, `bun run doctor`, `bun run verify:faults`.
