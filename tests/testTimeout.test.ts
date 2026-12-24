import { expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

test("a plain run gives every file 30 seconds, not only the first", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ev-limit-"))
  const files = ["first", "second", "third"].map((name) =>
    join(dir, `${name}.test.ts`)
  )
  await Promise.all(
    files.map((file) =>
      writeFile(
        file,
        // Only Bun's built-in vitest module tells a test its own limit.
        `import { beforeAll } from "bun:test"
         import { test } from "vitest"
         beforeAll(() => Bun.sleep(300))
         test("sample", ({ task }) => console.log("LIMIT=" + task.timeout))`
      )
    )
  )
  // The run starts here, so that this repository's own bunfig.toml applies to it. A hook without the shared limit
  // gets these 100 milliseconds and fails.
  const run = Bun.spawnSync(
    [process.execPath, "test", "--timeout=100", ...files],
    { cwd: join(import.meta.dir, "..") }
  )
  expect(run.stderr.toString()).not.toContain("timed out")
  expect(run.stdout.toString().match(/LIMIT=\d+/g)).toEqual([
    "LIMIT=30000",
    "LIMIT=30000",
    "LIMIT=30000"
  ])
  expect(run.exitCode).toBe(0)
}, 60_000)
