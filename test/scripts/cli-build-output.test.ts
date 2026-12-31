import { execFile } from "node:child_process"
import { mkdtemp, readFile, rm, stat, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { promisify } from "node:util"

import { expect, it } from "vitest"

import { expectedEffectCohort } from "../../scripts/effect-cohort.js"

const SPAWNED_PROCESS_TEST_TIMEOUT_MS = 15_000
const run = promisify(execFile)
it(
  "checks prepared default and builds isolated CLI executables with certified provenance",
  { timeout: SPAWNED_PROCESS_TEST_TIMEOUT_MS },
  async () => {
    const directory = await mkdtemp(join(tmpdir(), "cli-output-"))
    try {
      await symlink(resolve("node_modules"), join(directory, "node_modules"), "dir")
      const isolated = join(directory, "nested", "cli.cjs")
      await run(process.execPath, ["scripts/build-cli.mjs", `--outfile=${isolated}`], {
        timeout: SPAWNED_PROCESS_TEST_TIMEOUT_MS
      })
      for (const destination of ["packages/huly-cli/dist/index.cjs", isolated]) {
        expect((await readFile(destination, "utf8")).startsWith("#!/usr/bin/env node\n")).toBe(true)
        expect(await readFile(destination, "utf8")).toContain(expectedEffectCohort().marker)
        expect((await stat(destination)).mode & 0o777).toBe(0o755)
        expect((await run(process.execPath, [destination, "--help"])).stdout).toContain("huly")
      }
      await expect(run(process.execPath, ["scripts/build-cli.mjs", "--unsupported"])).rejects.toThrow()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
)
