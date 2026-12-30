import assert from "node:assert/strict"
import { assertEqual, assertSuccess } from "./measure.mjs"

const stateScenario = (assigned) => async (runtime, expected) => {
  const task = assigned ? "candidate-assigned-open" : "candidate-open"
  const start = runtime.calls.length
  const proxy = runtime.exposure.context.resolvedMode === "proxy" &&
    !runtime.exposure.visibleNativeRegistry.tools.has("list_issues")
  const args = { project: "BENCH", state: "open", limit: 50, ...(assigned ? { assignee: "Alex Morgan" } : {}) }
  const response = await runtime.call(proxy ? "invoke_tool" : "list_issues",
    proxy ? { toolName: "list_issues", arguments: args } : args, { label: task })
  const value = assertSuccess(response, task)
  const rows = proxy ? value.result : value
  const ids = assigned ? expected.assignedOpenIds : expected.openIds
  assertEqual(rows.map((row) => row.issueId), ids, `${task}: reference union ordered IDs`)
  assertEqual(rows, ids.map((id) => expected.summaryRows.find((row) => row.issueId === id)), `${task}: summary facts`)
  const calls = runtime.calls.slice(start)
  assert.equal(calls.length, 1, `${task}: one invocation`)
  const reads = calls.flatMap((call) => call.sdkReads)
  const selections = reads.filter((read) => read.classRef === "tracker:class:Issue" && read.method === "findAll")
  assert.equal(selections.length, 1, `${task}: no per-category query loop`)
  assert.equal(selections[0].query.status.$in.length, 4, `${task}: all project open status IDs`)
  assert.equal(selections[0].options.limit, 50, `${task}: global limit`)
  return [{
    task, calls: calls.length, returnedIds: ids,
    semanticChecks: ["one invocation", "reference category union", "full summary facts", "closed decoys excluded"]
  }]
}

const filteredStateScenario = (parent) => async (runtime, expected) => {
  const task = parent ? "candidate-open-parent" : "candidate-open-combined-limit"
  const proxy = runtime.exposure.context.resolvedMode === "proxy" &&
    !runtime.exposure.visibleNativeRegistry.tools.has("list_issues")
  const args = parent
    ? { project: "CTX", parentIssue: "CTX-1", state: "open", limit: 3 }
    : { project: "BENCH", state: "open", limit: 5, assignee: "Alex Morgan", creator: "Alex Morgan",
        label: "Customer", milestone: "Winter launch", titleSearch: "Deliver" }
  const response = await runtime.call(proxy ? "invoke_tool" : "list_issues",
    proxy ? { toolName: "list_issues", arguments: args } : args, { label: task })
  const value = assertSuccess(response, task)
  const rows = proxy ? value.result : value
  const facts = parent ? expected.context.childFacts.slice(0, 3)
    : expected.assignedOpenIds.slice(0, 5).map((id) => expected.summaryRows.find((row) => row.issueId === id))
  assertEqual(rows, facts, `${task}: filters apply before one global descending limit`)
  return [{ task, calls: 1, returnedIds: rows.map((row) => row.issueId),
    semanticChecks: ["state with existing filters", "global descending limit", "summary facts"] }]
}

export const stateScenarios = [stateScenario(false), stateScenario(true), filteredStateScenario(false), filteredStateScenario(true)]
