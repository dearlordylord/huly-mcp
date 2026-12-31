import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { Schema } from "effect"
import { loadFixture } from "./fixture.mjs"
import { makeRuntime, profiles } from "./runtime.mjs"
import { checkFacts, TaskManifest } from "./paired-tasks.mjs"

const main = async () => {
  const [manifestPath, side] = process.argv.slice(2)
  assert.ok(side === "baseline" || side === "candidate", "benchmark side required")
  const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(TaskManifest))(await readFile(manifestPath, "utf8"), { onExcessProperty: "error" })
  const { fixture } = await loadFixture()
  const tasks = []
  for (const task of manifest.tasks) {
    const timing = []
    const runtime = await makeRuntime(fixture, profiles.find(profile => profile.name === task.profile), { observeTiming: sample => timing.push(sample) })
    try {
      const discovery = await runtime.list()
      const coldTiming = timing.filter(sample => sample.method === "tools/list")
      const responses = []
      for (const request of task[side].requests) {
        assert.ok(discovery.listedNames.includes(request.name), `${task.task}: ${request.name} must be model-visible in this profile`)
        const response = await runtime.call(request.name, request.arguments, { error: request.error })
        assert.deepEqual((response.structuredContent?.warnings ?? []).map(warning => warning.code), request.warnings, `${task.task}: warnings`)
        responses.push(response)
      }
      checkFacts(task, side, responses)
      tasks.push({ task: task.task, profile: task.profile, verified: true, ...(task.gap === undefined ? {} : { gap: task.gap }), discovery, coldTiming, timing: timing.filter(sample => sample.method !== "tools/list"), calls: runtime.calls })
    } catch (error) {
      tasks.push({ task: task.task, profile: task.profile, verified: false, error: error.stack ?? String(error), coldTiming: timing.filter(sample => sample.method === "tools/list"), timing: timing.filter(sample => sample.method !== "tools/list"), calls: runtime.calls })
    } finally {
      await runtime.close()
    }
  }
  process.stdout.write(JSON.stringify({ side, tasks }) + "\n")
}
main().catch(error => { process.stderr.write(`${error.stack ?? error}\n`); process.exitCode = 1 })
