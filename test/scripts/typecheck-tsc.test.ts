import { spawnSync } from "node:child_process"
import { copyFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { describe, expect, it } from "vitest"

const runTypecheck = (source?: string) => {
  const cwd = mkdtempSync(join(tmpdir(), "huly-typecheck-"))
  try {
    copyFileSync("package.json", join(cwd, "package.json"))
    symlinkSync(resolve("scripts"), join(cwd, "scripts"), "dir")
    if (source !== undefined) {
      symlinkSync(resolve("node_modules"), join(cwd, "node_modules"), "dir")
      writeFileSync(join(cwd, "tsconfig.json"), JSON.stringify({ files: ["input.ts"] }))
      writeFileSync(join(cwd, "input.ts"), source)
    }
    const result = spawnSync("pnpm", ["run", "typecheck:tsc"], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, pnpm_config_verify_deps_before_run: "false" },
      timeout: 10_000
    })
    expect(result.error).toBeUndefined()
    return result
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

describe("typecheck:tsc", { timeout: 15_000 }, () => {
  it("accepts a clean project", () => {
    expect(runTypecheck("const value: number = 1").status).toBe(0)
  })

  it("fails when the compiler cannot start", () => {
    const result = runTypecheck()
    expect(result.status).toBeGreaterThan(0)
    expect(result.stderr).toContain("MODULE_NOT_FOUND")
  })

  it("reports errors outside the usual source directories", () => {
    const result = runTypecheck('const value: "expected" = "text(1,2): suggestion TS1234: wrong"')
    expect(result.status).toBeGreaterThan(0)
    expect(result.stdout).toContain("error TS2322")
  })
})
