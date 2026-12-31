import assert from "node:assert/strict"
import { assertEqual, assertSuccess, median } from "./measure.mjs"

export const searchCases = async (runtime, cases, set) => {
  const results = []
  for (const entry of cases) {
    const relevantVisible = entry.acceptable.filter((name) => runtime.visibleNames.has(name))
    const response = await runtime.call("search_tools", { query: entry.query }, { label: `${set}:${entry.query}` })
    const value = assertSuccess(response, entry.query)
    const names = value.matches.map((match) => match.name)
    assert.ok(
      names.every((name) => runtime.visibleNames.has(name)),
      `scope leak for ${entry.query}`
    )
    if (entry.acceptable.length === 0) assertEqual(names, [], `miss ${entry.query}`)
    const eligible = relevantVisible.length > 0
    const top1 = eligible && relevantVisible.includes(names[0])
    const top5 = eligible && names.slice(0, 5).some((name) => relevantVisible.includes(name))
    results.push({
      query: entry.query,
      acceptable: entry.acceptable,
      relevantVisible,
      returnedNames: names,
      eligible,
      top1,
      top5
    })
  }
  const eligible = results.filter((result) => result.eligible)
  return {
    set,
    cases: results,
    eligible: eligible.length,
    top1: { hits: eligible.filter((result) => result.top1).length, total: eligible.length },
    top5: { hits: eligible.filter((result) => result.top5).length, total: eligible.length }
  }
}

const invoke = async (runtime, name, args, label, warningCodes = []) => {
  const proxy =
    runtime.exposure.context.resolvedMode === "proxy" && !runtime.exposure.visibleNativeRegistry.tools.has(name)
  const response = await runtime.call(
    proxy ? "invoke_tool" : name,
    proxy ? { toolName: name, arguments: args } : args,
    { label }
  )
  const value = assertSuccess(response, label, warningCodes)
  return proxy ? value.result : value
}

const assertList = (rows, expectedIds, summaries, label) => {
  assertEqual(
    rows.map((row) => row.issueId),
    expectedIds,
    `${label}: stable ordered IDs`
  )
  const expectedRows = expectedIds.map((id) => summaries.find((row) => row.issueId === id))
  assertEqual(rows, expectedRows, `${label}: full independently expected summary facts`)
}

export const readScenarios = async (runtime, expected) => {
  const results = []
  for (const assigned of [false, true]) {
    const label = assigned ? "assigned-open" : "open"
    const start = runtime.calls.length
    const byCategory = []
    for (const statusCategory of ["UnStarted", "ToDo", "Active"]) {
      byCategory.push(
        await invoke(
          runtime,
          "list_issues",
          { project: "BENCH", statusCategory, limit: 50, ...(assigned ? { assignee: "Alex Morgan" } : {}) },
          `${label}:${statusCategory}`
        )
      )
    }
    const merged = byCategory.flat().sort((a, b) => b.modifiedOn - a.modifiedOn)
    const ids = assigned ? expected.assignedOpenIds : expected.openIds
    assertList(merged, ids, expected.summaryRows, label)
    results.push({
      task: label,
      calls: runtime.calls.length - start,
      returnedIds: ids,
      semanticChecks: ["ordered IDs", "titles", "labels", "creator", "assignee", "milestone", "closed decoys excluded"]
    })
  }
  const issue = await invoke(runtime, "get_issue", { project: "CTX", identifier: "CTX-1" }, "known-issue")
  assertEqual(
    [issue.issueId, issue.identifier, issue.title],
    [expected.context.issueId, expected.context.identifier, expected.context.title],
    "known issue"
  )
  assertEqual(issue, expected.context.detail, "known issue full expected detail")
  results.push({
    task: "known-issue",
    calls: 1,
    returnedIds: [issue.issueId],
    semanticChecks: ["stable ID", "identifier", "title"]
  })
  const start = runtime.calls.length
  const detail = await invoke(runtime, "get_issue", { project: "CTX", identifier: "CTX-1" }, "context:detail")
  const comments = await invoke(
    runtime,
    "list_comments",
    { project: "CTX", issueIdentifier: "CTX-1", limit: 50 },
    "context:comments"
  )
  const children = await invoke(
    runtime,
    "list_issues",
    { project: "CTX", parentIssue: "CTX-1", limit: 20 },
    "context:children"
  )
  const relations = await invoke(
    runtime,
    "list_issue_relations",
    { project: "CTX", issueIdentifier: "CTX-1" },
    "context:relations",
    expected.context.warningCodes
  )
  assertEqual(detail, expected.context.detail, "context detail")
  assertEqual(comments, expected.context.commentFacts, "comment authors, dates and full bodies")
  assertEqual(relations, expected.context.relationFacts, "relation identifiers, classes, titles and degraded IDs")
  assertEqual(
    comments.map((comment) => comment.id),
    expected.context.commentIds,
    "context all comments"
  )
  assertEqual(
    comments.slice(-10).map((comment) => comment.id),
    expected.context.boundedCommentIds,
    "context newest ten"
  )
  assertEqual(
    comments.map((comment) => comment.body),
    Array.from({ length: 15 }, (_, i) => `Discussion update ${String(i + 1).padStart(2, "0")}`),
    "comment bodies"
  )
  assertEqual(
    children.map((child) => child.issueId),
    expected.context.childIds,
    "children recency"
  )
  assertEqual(children, expected.context.childFacts, "children full independently expected summary facts")
  for (const group of ["blockedBy", "blocks", "relations", "documents"]) {
    assertEqual(
      relations[group].map((entry) => entry._id),
      expected.context[group],
      `context ${group}`
    )
  }
  results.push({
    task: "working-context",
    calls: runtime.calls.length - start,
    returnedIds: {
      issue: issue.issueId,
      comments: expected.context.boundedCommentIds,
      children: expected.context.childIds,
      blockedBy: expected.context.blockedBy,
      blocks: expected.context.blocks,
      relations: expected.context.relations,
      documents: expected.context.documents
    },
    semanticChecks: [
      "detail",
      "newest discussion selected from complete component result",
      "comment bodies",
      "children recency",
      "child identifiers, titles, statuses, assignments and summary metadata",
      "both blocking directions",
      "documents",
      "degraded reference warning"
    ]
  })
  const overflow = await invoke(
    runtime,
    "list_comments",
    { project: "CTX", issueIdentifier: "CTX-1", limit: 10 },
    "overflow:oldest-comments"
  )
  assertEqual(
    overflow.map((comment) => comment.id),
    expected.context.commentIds.slice(0, 10),
    "legacy comment overflow"
  )
  results.push({
    task: "overflow",
    calls: 1,
    returnedIds: overflow.map((comment) => comment.id),
    semanticChecks: ["existing limit preserved", "oldest-first gap disclosed"],
    gap: "list_comments limit 10 cannot retrieve newest ten of fifteen; no cursor. Equivalent baseline uses limit 50."
  })
  return results
}

export const pairedListScenario = async (runtime, expected) => {
  const response = await runtime.call(
    "list_issues",
    { project: "BENCH", hasAssignee: true, limit: 30 },
    { label: "paired-summary-30" }
  )
  const rows = assertSuccess(response, "paired-summary-30")
  assertList(rows, expected.openIds, expected.summaryRows, "paired-summary-30")
  return {
    task: "paired-summary-30",
    returnedIds: rows.map((row) => row.issueId),
    semanticChecks: ["same ordered thirty stable IDs", "summary metadata"]
  }
}

export const summaryMetrics = (calls) => ({
  searchMedianTokens: median(
    calls.filter((call) => call.label.startsWith("primary:")).map((call) => call.structuredResult.tokens)
  ),
  schemaMedianTokens: median(
    calls.filter((call) => call.label.startsWith("schema:")).map((call) => call.structuredResult.tokens)
  )
})
