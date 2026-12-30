import assert from "node:assert/strict"
import { Schema } from "effect"
import { loadFixture } from "./fixture.mjs"
import { makeRuntime, profiles } from "./runtime.mjs"
import { assertSuccess, makeMeasure } from "./measure.mjs"

const Metric = Schema.Struct({ calls: Schema.Int, backendReads: Schema.Int, utf8Bytes: Schema.Int, tokens: Schema.Int })
const Result = Schema.Struct({ profile: Schema.String, bodyUtf8Bytes: Schema.Int, context: Metric, components: Metric, semanticChecks: Schema.Array(Schema.String) })

export const measureContextBodies = async () => {
  const { fixture, expected } = await loadFixture()
  const rootId = expected.context.issueId
  const fullBody = "Full text remains available in issue descriptions and comments.\n".repeat(1024)
  const newest = fixture.documents.filter((row) => row._class === "chunter:class:ChatMessage" && row.attachedTo === rootId).at(-1)
  assert.ok(newest, "large body fixture needs a discussion message")
  const changed = { ...fixture, markup: { ...fixture.markup, "context-description": fullBody }, documents: fixture.documents
    .filter((row) => row._class !== "chunter:class:ChatMessage" || row.attachedTo !== rootId || row._id === newest._id)
    .map((row) => row._id === newest._id ? { ...row, message: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: fullBody }] }] }) } : row) }
  const { size } = makeMeasure()
  const results = []
  for (const profile of profiles) {
    const runtime = await makeRuntime(changed, profile)
    const invoke = async (tool, args, label, warnings = []) => {
      const native = runtime.exposure.context.resolvedMode !== "proxy" || runtime.exposure.visibleNativeRegistry.tools.has(tool)
      const reply = await runtime.call(native ? tool : "invoke_tool", native ? args : { toolName: tool, arguments: args }, { label })
      const value = assertSuccess(reply, label, warnings)
      return native ? value : value.result
    }
    try {
      const context = await invoke("get_issue_context", { project: "CTX", identifier: "CTX-1" }, "large-body-context", expected.context.warningCodes)
      const detail = await invoke("get_issue", { project: "CTX", identifier: "CTX-1" }, "large-body-detail")
      const comments = await invoke("list_comments", { project: "CTX", issueIdentifier: "CTX-1", limit: 10 }, "large-body-comments")
      const children = await invoke("list_issues", { project: "CTX", parentIssue: "CTX-1", view: "compact", limit: 20 }, "large-body-children")
      const relations = await invoke("list_issue_relations", { project: "CTX", issueIdentifier: "CTX-1" }, "large-body-relations", expected.context.warningCodes)
      assert.deepEqual(context.issue, detail)
      assert.deepEqual(context.comments.items, comments)
      assert.deepEqual(context.children.items, children)
      for (const group of Object.keys(relations)) assert.deepEqual(context.relations[group].items, relations[group])
      assert.equal(context.issue.description, fullBody)
      assert.ok(context.comments.items[0].body.includes(fullBody.trim()))
      assert.equal(context.comments.hasMore, false)
      const componentValues = { issue: detail, comments, children, relations }
      const metric = (calls, value) => ({ calls: calls.length, backendReads: calls.reduce((total, call) => total + call.backendReadCount, 0), ...size(value) })
      results.push(Schema.decodeUnknownSync(Result)({ profile: profile.name, bodyUtf8Bytes: Buffer.byteLength(fullBody, "utf8"),
        context: metric(runtime.calls.slice(0, 1), context), components: metric(runtime.calls.slice(1), componentValues),
        semanticChecks: ["identical complete detail/comment/child/relation facts", "full description and comment bodies", "large bodies measured separately from row bounds", "one context invocation versus four component invocations", "offline serialization/token estimates; advisory timing belongs to paired campaign"] }))
    } finally { await runtime.close() }
  }
  return Schema.decodeUnknownSync(Schema.Array(Result))(results)
}
if (process.argv.includes("--measure-context-bodies")) {
  measureContextBodies().then((results) => process.stdout.write(JSON.stringify(results, null, 2) + "\n")).catch((error) => { process.stderr.write(String(error) + "\n"); process.exitCode = 1 })
}
