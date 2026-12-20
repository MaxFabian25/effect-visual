import { defineConfig } from "vite-plus"

const bunTests = "**/*[._]{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}".replace(
  /[a-z]/g,
  (letter) => `[${letter}${letter.toUpperCase()}]`
)

const callerMode = process.env["BUN_TEST_CALLER_MODE"]
const options = process.env["BUN_TEST_OPTIONS"]
// Only the Vite+ process needs the launcher's --no-env-file flag.
if (callerMode !== undefined) delete process.env["BUN_OPTIONS"]
const files = /(?:^|\s)["']?--(?:no-)?env-file(?:=|["']?(?:\s|$))/.test(
  options ?? ""
)
  ? []
  : ["--env-file=.env", "--env-file=.env.test", "--env-file=.env.test.local"]

export default defineConfig({
  envDir: false,
  oxc: { include: /\.([cm]?ts|[jt]sx)$/ },
  test: {
    env: {
      NODE_ENV: callerMode ?? "test",
      ...(options === undefined ? {} : { BUN_OPTIONS: options })
    },
    execArgv: files,
    include: [bunTests],
    exclude: ["**/node_modules/**", "**/.*/**"],
    testTimeout: 30_000,
    hookTimeout: 30_000
  }
})
