/**
 * Importing this file gives the program a temporary folder of its own, which disappears with it. A second process
 * waits for the program to end and then removes the folder, because a stopped program can't clean up after itself.
 * `bun test` loads this file through `bunfig.toml`.
 */
import { existsSync, mkdtempSync } from "node:fs"
import { readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, parse } from "node:path"

const SOCKETS = "browser"

const makeFolder = () => {
  try {
    // The system's own temporary folder can have a path that is too long for the sockets of a browser.
    return mkdtempSync("/tmp/ev-run-")
  } catch {
    // A sandbox can forbid writing to /tmp.
    return mkdtempSync(join(tmpdir(), "ev-run-"))
  }
}

const start = async () => {
  const folder = makeFolder()
  process.env.TMPDIR = folder
  process.env.AGENT_BROWSER_SOCKET_DIR = join(folder, SOCKETS)
  const cleaner = Bun.spawn([process.execPath, import.meta.path, folder], {
    // The pipe closes when this program ends, however it ends.
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
    env: process.env,
    detached: true
  })
  // A service manager stops both programs when a short run ends, so wait until the cleaner ignores that signal.
  const ready = cleaner.stdout.getReader()
  await ready.read()
  // An open pipe would keep this program from ending.
  await ready.cancel()
  cleaner.unref()
  return cleaner
}

/** Every file that agent-browser keeps for a session is named after that session. */
const openSessions = async (folder: string) => {
  const files = await readdir(join(folder, SOCKETS)).catch(() => [])
  return new Set(files.map((file) => parse(file).name))
}

const clean = async (folder: string) => {
  // A service manager sends the stop signal to this process too, but its work only starts then.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => undefined)
  process.stdout.write("ready")
  await Bun.stdin.text()
  // A browser that was just starting makes the folder again, so look until it stays away.
  for (let round = 0; round < 10 && existsSync(folder); round++) {
    const sessions = await openSessions(folder)
    await Promise.all(
      Array.from(sessions, (session) =>
        Bun.$`agent-browser --session ${session} close`.nothrow().quiet()
      )
    )
    await rm(folder, { recursive: true, force: true }).catch(() => undefined)
    await Bun.sleep(1000)
  }
}

const [folder] = process.argv.slice(2)
/** Exported so that it is never garbage collected, which would close the pipe too early. */
export const cleaner =
  import.meta.main && folder !== undefined ? await clean(folder) : await start()
