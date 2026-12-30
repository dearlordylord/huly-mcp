import assert from "node:assert/strict"

const metricFields = ["utf8Bytes", "tokens"]
const wireFields = ["requestUtf8Bytes", "responseUtf8Bytes"]
const readFields = ["sdkReadCount", "backendReadCount", "modelReadCount"]
const countFields = ["discovery", "invocations", "sdkReads", "backendReads", "modelReads"]
const pathFields = [
  "discoveryCalls",
  "invocationCalls",
  "backendReads",
  "sdkReads",
  "modelReads",
  ...wireFields,
  "textTokens",
  "structuredResultTokens",
  "catalogTokens"
]

export const measurementRegressions = (current, previous) => {
  const regressions = []
  const compare = (label, metric, after, before) => {
    if (after > before) regressions.push({ profile: current.name, label, metric, before, after })
  }
  const fields = (label, prefix, after, before, keys) => {
    for (const key of keys) compare(label, `${prefix}${key}`, after[key], before[key])
  }
  for (const key of ["namesDescriptionInput", "fullDefinitions"])
    fields("tools/list", `${key}.`, current.discovery[key], previous.discovery[key], metricFields)
  fields("tools/list", "", current.discovery, previous.discovery, [...wireFields, "count"])
  fields("profile", "counts.", current.counts, previous.counts, countFields)
  for (const oldCall of previous.calls) {
    const call = current.calls.find((item) => item.label === oldCall.label)
    assert.ok(call, `missing historical scenario ${previous.name}:${oldCall.label}`)
    fields(call.label, "", call, oldCall, [...wireFields, ...readFields])
    fields(call.label, "textRepresentation.", call.textRepresentation, oldCall.textRepresentation, metricFields)
    if (oldCall.structuredResult !== undefined) {
      assert.ok(call.structuredResult, `missing structured result ${previous.name}:${oldCall.label}`)
      fields(call.label, "structuredResult.", call.structuredResult, oldCall.structuredResult, metricFields)
    }
  }
  for (const oldTask of previous.tasks) {
    const task = current.tasks.find((item) => item.task === oldTask.task)
    assert.ok(task, `missing historical task ${previous.name}:${oldTask.task}`)
    if (oldTask.calls !== undefined) compare(oldTask.task, "calls", task.calls, oldTask.calls)
    for (const path of Object.keys(oldTask.paths ?? {})) {
      assert.ok(task.paths?.[path], `missing historical path ${previous.name}:${oldTask.task}:${path}`)
      fields(oldTask.task, `${path}.`, task.paths[path], oldTask.paths[path], pathFields)
    }
  }
  return regressions
}
