import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"

const run = (args) =>
  spawnSync(process.execPath, ["scripts/run-bundled.mjs", "scripts/mcp-benchmark/run.mjs", ...args], {
    encoding: "utf8",
    maxBuffer: 20_000_000
  })
const contracts = spawnSync(process.execPath, ["scripts/run-bundled.mjs", "scripts/mcp-benchmark/contracts.test.mjs"], {
  encoding: "utf8",
  maxBuffer: 20_000_000
})
process.stdout.write(contracts.stdout)
process.stderr.write(contracts.stderr)
assert.equal(contracts.status, 0, "benchmark boundary and regression contracts")
const baseline = process.argv.slice(2).filter((arg) => arg.startsWith("--baseline="))
const checked = run(["--check", ...baseline])
process.stdout.write(checked.stdout)
process.stderr.write(checked.stderr)
assert.equal(checked.status, 0, "offline correctness and deterministic process comparison")
const controls = [
  ["wrong-fact", /open: stable ordered IDs/],
  ["missing-warning", /context:relations: warnings/],
  ["scope-leak", /scope leak for/],
  ["unexpected-error", /unexpected error/],
  ["missing-case", /required invocation inventory/]
]
for (const [name, message] of controls) {
  const result = run([`--negative-control=${name}`])
  assert.equal(result.status, 1, `negative control ${name} must fail`)
  assert.match(result.stderr, message, `negative control ${name} failed for an unrelated reason`)
  process.stdout.write(`Negative control ${name} rejected by its semantic gate.\n`)
}
