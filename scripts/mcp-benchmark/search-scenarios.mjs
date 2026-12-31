import assert from "node:assert/strict"
import { assertSuccess } from "./measure.mjs"

export const searchRankingScenario = async (runtime) => {
  if (runtime.exposure.context.resolvedMode !== "proxy") return [{
    task: "search-ranking",
    returnedIds: [],
    semanticChecks: ["native mode retains authoritative full definitions"]
  }]
  const start = runtime.calls.length
  const returnedIds = []
  for (const [query, target] of [
    ["get issue", "get_issue"],
    ["list issues", "list_issues"],
    ["open issues", "list_issues"],
    ["move issue", "move_issue"],
    ["assign issue", "update_issue"]
  ]) {
    const result = assertSuccess(await runtime.call("search_tools", { query }, { label: `search-ranking:${query}` }), query)
    assert.ok(result.matches.length <= 5, "default search limit")
    assert.ok(result.matches.some((match) => match.name === target), `intended operation ${query}`)
    if (query === "get issue") assert.equal(result.matches[0].name, target, "normalized exact name wins")
    for (const match of result.matches) {
      assert.ok(runtime.visibleNames.has(match.name), "search-ranking scope leak")
      assert.ok(Array.from(match.description).length <= 160, "preview Unicode code point budget")
    }
    returnedIds.push(target)
  }
  for (const [name, warning] of [
    ["move_issue", /Never auto-retry an uncertain move/u],
    ["delete_issue", /cannot be undone/u],
    ["update_issue", /assign or unassign/u]
  ]) {
    const result = assertSuccess(await runtime.call("search_tools", { query: name }, { label: `search-preview:${name}` }), name)
    assert.equal(result.matches.length, 1, "literal tool name returns only one scoped match")
    assert.equal(result.matches[0].name, name)
    assert.match(result.matches[0].description, warning, "mutation preview retains intent")
  }
  if (!runtime.visibleNames.has("list_documents")) {
    const result = assertSuccess(await runtime.call("search_tools", { query: "list_documents" }, { label: "search-ranking:hidden-exact" }), "hidden exact")
    assert.deepEqual(result.matches, [], "hidden literal tool name must not leak")
  }
  return [{
    task: "search-ranking",
    calls: runtime.calls.length - start,
    returnedIds,
    semanticChecks: ["top five tracker operations", "normalized exact first", "default five", "scoped exact names", "mutation intent", "Unicode previews"]
  }]
}

export const assertSearchBudget = (candidate, baseline) => {
  const current = candidate.profiles.find((profile) => profile.name === "auto-codex")
  const previous = baseline.profiles.find((profile) => profile.name === "auto-codex")
  assert.ok(current?.gateMetrics && previous?.gateMetrics, "default Codex search measurements required")
  const before = previous.gateMetrics.searchMedianTokens
  const after = current.gateMetrics.searchMedianTokens
  assert.ok(after <= before / 2, `search median must save at least 50%: ${after} vs ${before}`)
  return `search median ${before} -> ${after} tokens; savings ${1 - after / before}; minimum 0.5`
}
