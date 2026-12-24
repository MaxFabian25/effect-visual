import { vi } from "bun:test"

// `bun test` loads this file through `bunfig.toml`, where Bun 1.5.0 ignores `timeout`. In a run of several files,
// setDefaultTimeout() would reach only the first one (https://github.com/oven-sh/bun/issues/43787).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })
