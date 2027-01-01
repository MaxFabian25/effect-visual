# AGENTS.md — effect-visual

- Read `node_modules/effect/AGENTS.md` before writing Effect or Effect UI code.
- End relative imports in `.js`, including `import type`.
- Keep `src/core` pure. Pass data in from `src/compiler` or `src/ui`.
- **Errors**: use typed `Schema.TaggedError` classes from `src/errors.ts`.

## Verification

Run the full verification gate before finishing:

```bash
bun run verify
```

## Design principles

[PRINCIPLES.md](https://github.com/MaxFabian25/effect-config/blob/main/PRINCIPLES.md) says what this project builds and what it gives up for that. Read it before you choose between two ways or propose new work.
