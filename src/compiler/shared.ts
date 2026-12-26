import { mkdir, writeFile } from "node:fs/promises"
import * as path from "node:path"
import { Effect, Schema } from "effect"
import { CompileError } from "../errors.js"

export const openStruct = <Fields extends Schema.Struct.Fields>(
  fields: Fields
) =>
  Schema.StructWithRest(Schema.Struct(fields), [
    Schema.Record(Schema.String, Schema.Unknown)
  ])

export interface ProcessResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/** Fails with the reason when the command can't start. */
export const runProcess = (
  cmd: ReadonlyArray<string>,
  options: {
    readonly cwd?: string
    readonly env?: Record<string, string | undefined>
  }
): Effect.Effect<ProcessResult, string> =>
  Effect.tryPromise({
    try: async (signal) => {
      const proc = Bun.spawn([...cmd], {
        ...options,
        stdout: "pipe",
        stderr: "pipe"
      })
      const onAbort = () => {
        try {
          proc.kill()
        } catch {
          // Process already exited.
        }
      }
      signal.addEventListener("abort", onAbort, { once: true })
      try {
        const [stdout, stderr, exitCode] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
          proc.exited
        ])
        return { exitCode, stdout, stderr }
      } finally {
        signal.removeEventListener("abort", onAbort)
      }
    },
    catch: (error) => (error instanceof Error ? error.message : String(error))
  })

export const writeText = (
  file: string,
  text: string
): Effect.Effect<void, CompileError> =>
  Effect.tryPromise({
    try: async (signal) => {
      await mkdir(path.dirname(path.resolve(file)), { recursive: true })
      await writeFile(file, text, { encoding: "utf8", signal })
    },
    catch: (error) =>
      new CompileError({
        message: `Failed to write ${file}: ${error instanceof Error ? error.message : String(error)}`
      })
  })
