import assert from "node:assert/strict"
import { assertEqual, assertSuccess, makeMeasure } from "./measure.mjs"

export const compactFacts = (row) => ({
  issueId: row.issueId, identifier: row.identifier, title: row.title, status: row.status,
  ...(row.priority === undefined ? {} : { priority: row.priority }),
  ...(row.assignee === undefined ? {} : { assignee: row.assignee })
})

export const compactScenario = async (runtime, expected) => {
  const proxy = runtime.exposure.context.resolvedMode === "proxy" &&
    !runtime.exposure.visibleNativeRegistry.tools.has("list_issues")
  const invoke = async (args, label) => {
    const response = await runtime.call(proxy ? "invoke_tool" : "list_issues",
      proxy ? { toolName: "list_issues", arguments: args } : args, { label })
    const value = assertSuccess(response, label)
    return proxy ? value.result : value
  }
  const args = { project: "BENCH", hasAssignee: true, limit: 30 }
  const summary = await invoke({ ...args, view: "summary" }, "candidate-summary-30")
  const compact = await invoke({ ...args, view: "compact" }, "candidate-compact-30")
  assertEqual(summary.map((row) => row.issueId), expected.openIds, "paired thirty summary IDs")
  assertEqual(compact.map((row) => row.issueId), expected.openIds, "paired thirty compact IDs")
  assertEqual(summary, expected.openIds.map((id) => expected.summaryRows.find((row) => row.issueId === id)),
    "paired summary exact facts")
  assertEqual(compact, summary.map(compactFacts), "paired compact exact facts and keys")
  const { size } = makeMeasure()
  const summaryTokens = size(summary).tokens
  const compactTokens = size(compact).tokens
  assert.ok(compactTokens <= summaryTokens * 0.6, `compact token reduction >=40%: ${compactTokens}/${summaryTokens}`)
  const call = runtime.calls.find((entry) => entry.label === "candidate-compact-30")
  const reads = call.sdkReads
  assertEqual(reads.map((read) => read.classRef), ["tracker:class:Project", "core:class:Status", "tracker:class:Issue"],
    "compact unfiltered read skips enrichment-only SDK queries")
  const selection = reads.at(-1)
  assertEqual(selection.options.limit, 30, "compact global limit")
  assertEqual(selection.options.sort, { modifiedOn: -1 }, "compact order")
  assertEqual(selection.query.assignee, { $ne: null }, "compact filter before limit")
  for (const [index, filters] of [
    { state: "open", assignee: "Alex Morgan", creator: "Alex Morgan", label: "Customer", milestone: "Winter launch", titleSearch: "Deliver", limit: 5 },
    { state: "closed" }, { state: "all", hasMilestone: false },
    { statusCategory: "Active" }, { status: "In progress" },
    { project: "CTX", parentIssue: "CTX-1", limit: 3 },
    { titleSearch: "no such frozen title" }
  ].entries()) {
    const parameters = { project: "BENCH", ...filters }
    const full = await invoke({ ...parameters, view: "summary" }, `candidate-summary-filter-${index}`)
    const short = await invoke({ ...parameters, view: "compact" }, `candidate-compact-filter-${index}`)
    assertEqual(short, full.map(compactFacts), `compact filter ${index} same ordered facts`)
  }
  return [{ task: "candidate-summary-30", calls: 1, returnedIds: summary.map((row) => row.issueId),
    semanticChecks: ["same frozen thirty rows", "exact summary metadata"] }, { task: "candidate-compact-30", calls: 1, returnedIds: compact.map((row) => row.issueId),
    semanticChecks: [`compact result tokens ${compactTokens}/${summaryTokens}; >=40% reduction`,
      "same frozen thirty rows", "exact compact facts and keys", "no enrichment-only queries", "paired filter families"] }]
}
