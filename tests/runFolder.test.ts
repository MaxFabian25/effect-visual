import { expect, test } from "bun:test"
import { existsSync, readdirSync } from "node:fs"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

const until = async (done: () => boolean) => {
  const end = Date.now() + 20_000
  while (!done() && Date.now() < end) await Bun.sleep(20)
}

/** Runs a test that makes a folder and then does `last`. */
const leavesNothing = async (
  last: string,
  ending: string,
  cwd = join(import.meta.dir, "..")
) => {
  const dir = await mkdtemp(join(tmpdir(), "ev-endings-"))
  const system = join(dir, "system")
  await mkdir(system)
  const file = join(dir, "sample.test.ts")
  const made = join(dir, "made")
  await writeFile(
    file,
    `import { expect, test } from "bun:test"
     import { existsSync, mkdtempSync, writeFileSync } from "node:fs"
     import { tmpdir } from "node:os"
     import { join } from "node:path"
     test("sample", async () => {
       const folder = mkdtempSync(join(tmpdir(), "sample-"))
       Bun.gc(true)
       await Bun.sleep(300)
       expect(existsSync(folder)).toBe(true)
       writeFileSync(${JSON.stringify(made)}, folder)
       ${last}
     }, 30_000)`
  )
  // The run starts in `cwd`, so that the matching bunfig.toml applies to it.
  const run = Bun.spawnSync([process.execPath, "test", file], {
    cwd,
    env: { ...process.env, TMPDIR: system }
  })
  expect(String(run.exitCode ?? run.signalCode)).toBe(ending)
  const folder = dirname(await Bun.file(made).text())
  expect(folder).not.toBe(system)
  expect(folder).toStartWith("/tmp/ev-run-")

  await until(() => !existsSync(folder))
  expect(existsSync(folder)).toBe(false)
  expect(readdirSync(system)).toEqual([])
  return { dir, folder }
}

const runs = (pid: number) => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

const EFFECT = import.meta.resolve("effect")
const CHECK = join(import.meta.dir, "../src/compiler/check.ts")
const PAGE = join(import.meta.dir, "../README.md")
const RUN_FOLDER = join(import.meta.dir, "../scripts/run-folder.ts")
const KILL = "process.kill(process.pid, 'SIGKILL')"

test(
  "a test run that passes leaves no temporary folder",
  () => leavesNothing("", "0"),
  60_000
)

test(
  "a test run started inside tests/ leaves no temporary folder",
  () => leavesNothing("", "0", import.meta.dir),
  60_000
)

test(
  "a test run with a failing test leaves no temporary folder",
  () => leavesNothing("expect(1).toBe(2)", "1"),
  60_000
)

test(
  "a test run that is killed leaves no temporary folder",
  () => leavesNothing(KILL, "SIGKILL"),
  60_000
)

test(
  "a test run whose processes all get the stop signal leaves no temporary folder",
  () =>
    leavesNothing(
      `const { cleaner } = await import(${JSON.stringify(RUN_FOLDER)})
       cleaner.kill("SIGTERM")
       await Bun.sleep(300)
       process.kill(process.pid, "SIGTERM")
       await Bun.sleep(20_000)`,
      "SIGTERM"
    ),
  60_000
)

test("a stop signal right after the start leaves no temporary folder", async () => {
  const run = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `const { cleaner } = await import(${JSON.stringify(RUN_FOLDER)})
     cleaner.kill("SIGTERM")
     console.log(process.env.TMPDIR)`
    ],
    { timeout: 20_000 }
  )
  expect(run.exitCode).toBe(0)
  const folder = run.stdout.toString().trim()
  expect(folder).toStartWith("/tmp/ev-run-")
  await until(() => !existsSync(folder))
  expect(existsSync(folder)).toBe(false)
}, 60_000)

test.skipIf(Bun.which("agent-browser") === null)(
  "a test run that is killed takes its open browser with it",
  async () => {
    const { dir, folder } = await leavesNothing(
      `const { Effect } = await import(${JSON.stringify(EFFECT)})
       const { checkBrowserHtml } = await import(${JSON.stringify(CHECK)})
       void Effect.runPromise(checkBrowserHtml(${JSON.stringify(PAGE)}))
       const sockets = process.env.AGENT_BROWSER_SOCKET_DIR
       const find = (pattern, cwd) => Array.from(new Bun.Glob(pattern).scanSync(cwd))
       // Chrome writes this file once it is open.
       while (find("agent-browser-chrome-*/DevToolsActivePort", tmpdir()).length === 0) await Bun.sleep(20)
       await Bun.write(join(import.meta.dir, "pid"), Bun.file(join(sockets, find("*.pid", sockets)[0])))
       ${KILL}`,
      "SIGKILL"
    )
    const pid = Number(await Bun.file(join(dir, "pid")).text())
    expect(pid).toBeGreaterThan(1)
    await until(() => !runs(pid))
    expect(runs(pid)).toBe(false)
    expect(existsSync(folder)).toBe(false)
  },
  60_000
)
