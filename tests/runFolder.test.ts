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
const leavesNothing = async (last: string, ending: string) => {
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
  // The run starts here, so that this repository's own bunfig.toml applies to it.
  const run = Bun.spawnSync([process.execPath, "test", file], {
    cwd: join(import.meta.dir, ".."),
    env: { ...process.env, TMPDIR: system }
  })
  expect(String(run.exitCode ?? run.signalCode)).toBe(ending)
  const folder = dirname(await Bun.file(made).text())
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

const KILL = "process.kill(process.pid, 'SIGKILL')"

test(
  "a test run that passes leaves no temporary folder",
  () => leavesNothing("", "0"),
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

test.skipIf(Bun.which("agent-browser") === null)(
  "a test run that is killed takes its open browser with it",
  async () => {
    const { dir, folder } = await leavesNothing(
      `const command = ["agent-browser", "--session", "ev-ending", "open", "data:text/html,open"]
       expect(Bun.spawnSync(command, { env: process.env }).exitCode).toBe(0)
       const pid = join(process.env.AGENT_BROWSER_SOCKET_DIR, "ev-ending.pid")
       await Bun.write(join(import.meta.dir, "pid"), Bun.file(pid))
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
