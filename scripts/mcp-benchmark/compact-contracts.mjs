import assert from "node:assert/strict"
import { test } from "node:test"
import { loadFixture } from "./fixture.mjs"
import { makeRuntime, profiles } from "./runtime.mjs"
import { compactFacts } from "./compact-scenarios.mjs"

const runPaired = async (fixture, args) => {
  const runtime = await makeRuntime(fixture, profiles[1])
  try {
    const calls = []
    for (const view of ["summary", "compact"]) {
      const response = await runtime.call("list_issues", { ...args, view }, { label: `edge-${view}` })
      assert.notEqual(response.isError, true, JSON.stringify(response))
      calls.push(response.structuredContent)
    }
    const [summary, compact] = calls
    assert.deepEqual(compact.result, summary.result.map(compactFacts), "same ordered identities and compact facts")
    return { summary, compact, reads: runtime.calls.map((call) => call.sdkReads) }
  } finally {
    await runtime.close()
  }
}

test("compact preserves empty title, moved identity and omitted unavailable optionals", async () => {
  const { fixture, expected } = await loadFixture()
  const id = expected.openIds[0]
  const destination = fixture.documents.find((row) => row._class === "tracker:class:Project" && row.identifier === "CTX")
  const changed = { ...fixture, documents: fixture.documents.map((row) => row._id === id
    ? { ...row, space: destination._id, identifier: "CTX-900", title: "", priority: 999, assignee: "missing-person" }
    : row) }
  const { summary, compact } = await runPaired(changed, { project: "CTX", state: "all", limit: 200 })
  const moved = compact.result.find((row) => row.issueId === id)
  assert.deepEqual(moved, { issueId: id, identifier: "CTX-900", title: "", status: summary.result.find((row) => row.issueId === id).status })
  assert.deepEqual(Object.keys(moved), ["issueId", "identifier", "title", "status"])
  const source = await runPaired(changed, { project: "BENCH", state: "all", limit: 200 })
  assert.equal(source.compact.result.some((row) => row.issueId === id), false)
  assert.deepEqual(compact.warnings ?? [], [])
})

test("compact skips metadata warnings for work it omits and preserves label-filter warnings", async () => {
  const { fixture, expected } = await loadFixture()
  const id = expected.openIds[0]
  const changed = { ...fixture, documents: fixture.documents.map((row) => {
    if (row._id === id) return { ...row, createdBy: "missing-social", milestone: "missing-milestone" }
    if (row._class === "tags:class:TagReference" && row.attachedTo === id) return { ...row, color: -1 }
    return row
  }) }
  const unfiltered = await runPaired(changed, { project: "BENCH", state: "open", limit: 1 })
  assert.ok((unfiltered.summary.warnings ?? []).length > 0)
  assert.deepEqual(unfiltered.compact.warnings ?? [], [])
  const filtered = await runPaired(changed, { project: "BENCH", state: "open", label: "Customer", limit: 1 })
  const codes = (filtered.compact.warnings ?? []).map((warning) => warning.code)
  assert.ok(codes.includes("issue_label_metadata_degraded"), JSON.stringify(filtered.compact))
  assert.ok(filtered.reads[1].some((read) => read.classRef === "tags:class:TagReference"))
})

test("compact and summary preserve empty sets and selector failures", async () => {
  const { fixture } = await loadFixture()
  const { compact, summary } = await runPaired(fixture, { project: "BENCH", titleSearch: "absent fixture title" })
  assert.deepEqual(compact.result, [])
  assert.deepEqual(summary.result, [])
  const runtime = await makeRuntime(fixture, profiles[1])
  try {
    for (const view of ["compact", "summary"]) {
      const response = await runtime.call("list_issues", { project: "BENCH", view, state: "open", status: "Incoming" }, { label: `conflict-${view}`, error: true })
      assert.equal(response.isError, true)
    }
  } finally {
    await runtime.close()
  }
})


test("compact and summary retain every filter family on identical rows", async () => {
  const { fixture } = await loadFixture()
  for (const filters of [
    { assignee: "Alex Morgan" }, { creator: "Alex Morgan" }, { label: "Customer" },
    { milestone: "Winter launch" }, { hasMilestone: true }, { hasMilestone: false },
    { hasAssignee: true }, { hasAssignee: false }, { hasDueDate: true }, { hasDueDate: false },
    { component: "missing-component" }, { hasComponent: true }, { hasComponent: false },
    { isTopLevel: true }, { titleSearch: "Deliver" }, { titleRegex: "Deliver" },
    { descriptionSearch: "discussion" }, { creator: "Unknown Person" },
    { assignee: "Unknown Person" }, { status: "In progress" }, { statusCategory: "ToDo" }
  ]) await runPaired(fixture, { project: "BENCH", ...filters, limit: 5 })
})
