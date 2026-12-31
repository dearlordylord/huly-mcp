import { resolveAnnotations } from "../../src/mcp/tools/tool-annotations.js"
import assert from "node:assert/strict"
import { test } from "node:test"
import { loadFixture } from "./fixture.mjs"
import { makeRuntime, profiles } from "./runtime.mjs"
import { contextScenario } from "./context-scenarios.mjs"
import { addPathAccounting } from "./paths.mjs"

for (const profile of profiles) test(`context native/proxy typed facts and scopes: ${profile.name}`, async () => {
  const { fixture, expected } = await loadFixture()
  const runtime = await makeRuntime(fixture, profile)
  try {
    const discovery = await runtime.list()
    const tasks = await contextScenario(runtime, expected)
    const [task] = addPathAccounting(tasks, runtime.calls, discovery)
    assert.equal(task.paths.knownTool.invocationCalls, 1)
    assert.equal(task.paths.knownTool.discoveryCalls, 0)
    assert.equal(task.paths.coldDiscovery.invocationCalls, 1)
    assert.equal(task.paths.coldDiscovery.discoveryCalls, discovery.listedNames.includes("get_issue_context") ? 1 : 3)
    assert.ok(task.paths.knownTool.backendReads > 0)
    assert.equal(task.paths.coldDiscovery.backendReads, task.paths.knownTool.backendReads)
    assert.ok(task.paths.coldDiscovery.catalogTokens > 0)
    assert.ok(task.paths.knownTool.structuredResultTokens > 0)
    const name = profile.strict ? "invoke_tool" : "get_issue_context"
    if (profile.strict) {
      const response = await runtime.call("invoke_tool", { toolName: "list_projects", arguments: {} }, { label: "context-scope-denial", error: true })
      assert.equal(response.isError, true)
    }
    const contextTool = runtime.exposure.visibleNativeRegistry.tools.get(name)
    if (contextTool && name === "get_issue_context") assert.equal(resolveAnnotations(contextTool).readOnlyHint, true)
  } finally { await runtime.close() }
})

test("context SDK failure remains an error with no structured successful section", async () => {
  const { fixture } = await loadFixture()
  const runtime = await makeRuntime(fixture, profiles[1], { fail: true })
  try {
    const response = await runtime.call("get_issue_context", { project: "CTX", identifier: "CTX-1" }, { label: "context-sdk-failure", error: true })
    assert.equal(response.isError, true)
    assert.equal(response.structuredContent, undefined)
  } finally { await runtime.close() }
})
