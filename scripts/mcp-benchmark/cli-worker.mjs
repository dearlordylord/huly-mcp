import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { Schema } from "effect"
import { CliManifest, CliWorkerReport } from "./cli-contracts.mjs"
import { makeCliRuntime } from "./cli-runtime.mjs"
import { loadFixture } from "./fixture.mjs"
import { checkFacts } from "./paired-tasks.mjs"

const totals = calls => ({
  commandCount: calls.length,
  sdkReads: calls.reduce((sum, call) => sum + call.sdkReadCount, 0),
  modelReads: calls.reduce((sum, call) => sum + call.modelReadCount, 0),
  backendReads: calls.reduce((sum, call) => sum + call.backendReadCount, 0),
  argvUtf8Bytes: calls.reduce((sum, call) => sum + call.argvSerialized.utf8Bytes, 0),
  argvTokens: calls.reduce((sum, call) => sum + call.argvSerialized.tokens, 0),
  stdoutUtf8Bytes: calls.reduce((sum, call) => sum + call.stdoutSize.utf8Bytes, 0),
  stdoutTokens: calls.reduce((sum, call) => sum + call.stdoutSize.tokens, 0)
})
export const observeCliTasks = async (manifest, side, fixture, options) => {
  const tasks = []
  let production
  for (const task of manifest.tasks) {
    const runtime = await makeCliRuntime(fixture, options)
    if (production === undefined) production = runtime.production
    else assert.deepEqual(runtime.production, production, "production CLI catalog changed between tasks")
    const common = { task: task.task, profile: task.profile, discovery: "not applicable: CLI has no MCP discovery/schema exchange", coldTiming: [], timing: runtime.timing, calls: runtime.calls, failedCommands: runtime.failedCommands }
    try {
      const responses = []
      for (const request of task[side].requests) responses.push(await runtime.call(request, task.profile))
      checkFacts(task, side, responses)
      const presentation = task.profile === "json"
        ? { kind: "json", equivalence: "schema-decoded rendered output equals underlying operation result" }
        : { kind: "human", equivalence: "projection only; full-body savings unscored", gap: "Production human rendering selects columns, clips cells, and can omit nested groups. Underlying operation facts and visible issue identifiers/warnings are verified; stdout cost is a presentation observation, not equivalent full-body savings." }
      tasks.push({ ...common, verified: true, facts: "complete underlying operation facts verified", presentation, totals: totals(runtime.calls) })
    } catch (error) {
      tasks.push({ ...common, verified: false, error: error.stack ?? String(error) })
    }
  }
  return Schema.decodeUnknownSync(CliWorkerReport)({ side, production, tasks }, { onExcessProperty: "error" })
}
export const runCliWorker = async ([manifestPath, side]) => {
  assert.ok(side === "baseline" || side === "candidate", "benchmark side required")
  const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(CliManifest))(await readFile(manifestPath, "utf8"), { onExcessProperty: "error" })
  const { fixture } = await loadFixture()
  return observeCliTasks(manifest, side, fixture)
}
