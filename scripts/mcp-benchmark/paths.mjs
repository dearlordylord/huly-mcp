const totals = (calls) => ({
  discoveryCalls: calls.filter((call) => call.kind === "discovery").length,
  invocationCalls: calls.filter((call) => call.kind === "invocation").length,
  sdkReads: calls.reduce((sum, call) => sum + call.sdkReadCount, 0),
  modelReads: calls.reduce((sum, call) => sum + call.modelReadCount, 0),
  backendReads: calls.reduce((sum, call) => sum + call.backendReadCount, 0),
  requestUtf8Bytes: calls.reduce((sum, call) => sum + call.requestUtf8Bytes, 0),
  responseUtf8Bytes: calls.reduce((sum, call) => sum + call.responseUtf8Bytes, 0),
  textTokens: calls.reduce((sum, call) => sum + call.textRepresentation.tokens, 0),
  structuredResultTokens: calls.reduce((sum, call) => sum + (call.structuredResult?.tokens ?? 0), 0),
  catalogTokens: 0,
  labels: calls.map((call) => call.label)
})
export const discoveryLabelsFor = (tool) => {
  const tag = tool === "list_issue_relations" ? "relations" : tool === "get_issue_context" ? "context" : undefined
  return tag === undefined
    ? { search: `primary:${tool}`, schema: `schema:${tool}` }
    : { search: `path-search:${tag}`, schema: `path-schema:${tag}` }
}
const taskLabels = {
  "candidate-working-context": { prefix: "candidate-working-context", tools: ["get_issue_context"] },
  "candidate-compact-30": { prefix: "candidate-compact-30", tools: ["list_issues"] },
  "candidate-summary-30": { prefix: "candidate-summary-30", tools: ["list_issues"] },
  "candidate-open": { prefix: "candidate-open:", tools: ["list_issues"] },
  "candidate-assigned-open": { prefix: "candidate-assigned-open:", tools: ["list_issues"] },
  "candidate-open-combined-limit": { prefix: "candidate-open-combined-limit:", tools: ["list_issues"] },
  "candidate-open-parent": { prefix: "candidate-open-parent:", tools: ["list_issues"] },
  open: { prefix: "open:", tools: ["list_issues"] },
  "assigned-open": { prefix: "assigned-open:", tools: ["list_issues"] },
  "known-issue": { prefix: "known-issue", tools: ["get_issue"] },
  "working-context": { prefix: "context:", tools: ["get_issue", "list_comments", "list_issues", "list_issue_relations"] },
  overflow: { prefix: "overflow:", tools: ["list_comments"] },
  "paired-summary-30": { prefix: "paired-summary-30", tools: ["list_issues"] }
}
export const addPathAccounting = (tasks, calls, discovery) =>
  tasks.map((task) => {
    const selection = taskLabels[task.task]
    if (selection === undefined) return task
    const invocations = calls.filter((call) => call.label === task.task || call.label.startsWith(selection.prefix))
    const selectedLabels = selection.tools
      .filter((tool) => !discovery.listedNames.includes(tool))
      .flatMap((tool) => {
        const labels = discoveryLabelsFor(tool)
        return [labels.search, labels.schema]
      })
    const lookup = calls.filter((call) => selectedLabels.includes(call.label))
    const known = totals(invocations)
    const cold = totals([...lookup, ...invocations])
    return {
      ...task,
      paths: {
        knownTool: known,
        coldDiscovery: {
          ...cold,
          discoveryCalls: cold.discoveryCalls + 1,
          requestUtf8Bytes: cold.requestUtf8Bytes + discovery.requestUtf8Bytes,
          responseUtf8Bytes: cold.responseUtf8Bytes + discovery.responseUtf8Bytes,
          catalogTokens: discovery.fullDefinitions.tokens,
          labels: ["tools/list", ...cold.labels]
        }
      }
    }
  })
