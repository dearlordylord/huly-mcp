import assert from "node:assert/strict"
import { assertEqual, assertSuccess } from "./measure.mjs"
import { compactFacts } from "./compact-scenarios.mjs"
import { discoveryLabelsFor } from "./paths.mjs"

export const contextScenario = async (runtime, expected) => {
  const native = runtime.exposure.context.resolvedMode !== "proxy" || runtime.exposure.visibleNativeRegistry.tools.has("get_issue_context")
  if (!native) {
    const labels = discoveryLabelsFor("get_issue_context")
    const found = assertSuccess(await runtime.call("search_tools", { query: "get_issue_context" }, { label: labels.search }), "context tool discovery")
    assertEqual(found.matches.map((match) => match.name), ["get_issue_context"], "context scoped exact discovery")
    const schema = assertSuccess(await runtime.call("get_tool_schema", { toolName: "get_issue_context" }, { label: labels.schema }), "context input contract")
    assertEqual(schema.name, "get_issue_context", "context schema identity")
    assert.equal(Object.hasOwn(schema, "outputSchema"), false, "context default schema excludes output")
  }
  const args = { project: "CTX", identifier: "CTX-1", commentLimit: 10, childLimit: 20, relationLimit: 20 }
  const response = await runtime.call(native ? "get_issue_context" : "invoke_tool",
    native ? args : { toolName: "get_issue_context", arguments: args }, { label: "candidate-working-context" })
  const outer = assertSuccess(response, "candidate-working-context", expected.context.warningCodes)
  const result = native ? outer : outer.result
  if (!native) assertEqual((outer.warnings ?? []).map((warning) => warning.code), expected.context.warningCodes, "context proxy warnings")
  assertEqual(result.issue, expected.context.detail, "context exact standalone detail")
  assertEqual(result.comments.items, expected.context.commentFacts.slice(-10), "context newest full discussion facts")
  assertEqual(result.children.items, expected.context.childFacts.map(compactFacts), "context compact children facts")
  for (const group of ["blockedBy", "blocks", "relations", "documents"]) {
    assertEqual(result.relations[group].items, expected.context.relationFacts[group], `context ${group} facts`)
    assertEqual(result.relations[group].limit, 20, `context ${group} effective limit`)
    assertEqual(result.relations[group].hasMore, false, `context ${group} complete`)
  }
  assertEqual(result.comments.hasMore, expected.context.commentFacts.length > 10, "context newest discussion overflow")
  const read = runtime.calls.find((call) => call.label === "candidate-working-context")
  assert.ok(read.sdkReads.length < 25, "context bounded batch fan-out")
  const inverse = read.sdkReads.find((entry) => entry.query?.blockedBy !== undefined)
  assertEqual(inverse.options, { limit: 201, sort: { _id: 1 } }, "context bounded inverse query without inclusion projection")
  const comments = read.sdkReads.find((entry) => entry.classRef === "chunter:class:ChatMessage")
  assertEqual(comments.options, { limit: 11, sort: { createdOn: -1, _id: 1 } }, "context newest comments selection")
  return [{ task: "candidate-working-context", calls: 1, returnedIds: [result.issue.issueId],
    semanticChecks: ["exact standalone detail and relation facts", "full newest discussion bodies", "compact child identities", "independent limits and overflow", "bounded batch reference hydration", "oldest-first standalone comments cannot supply newest overflowing discussion"] }]
}
