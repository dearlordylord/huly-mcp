import assert from "node:assert/strict"
import { test } from "node:test"
import { Schema } from "effect"
import { checkFacts, pairOrder, spread, TaskManifest } from "./paired-tasks.mjs"

const component = { requests: [{ name: "get_issue", arguments: { issueId: "BENCH-1" }, error: false, warnings: [] }], facts: { id: { call: 0, path: ["result", "id"] } } }
const task = { task: "detail", profile: "auto-codex", expectedFacts: { id: "stable-id" }, baseline: component, candidate: component }
test("paired manifest proves shared facts before counting either component", () => {
  const manifest = Schema.decodeUnknownSync(TaskManifest)({ version: 1, tasks: [task] })
  checkFacts(manifest.tasks[0], "baseline", [{ result: { id: "stable-id" } }])
  checkFacts(manifest.tasks[0], "candidate", [{ result: { id: "stable-id" } }])
  assert.throws(() => checkFacts(task, "candidate", [{ result: { id: "wrong-id" } }]), /candidate:id/)
  assert.throws(() => checkFacts(task, "baseline", []), /missing component/)
  assert.throws(() => checkFacts({ ...task, expectedFacts: {} }, "baseline", []), /facts required/)
  assert.throws(() => Schema.decodeUnknownSync(TaskManifest)({ version: 1, tasks: [{ ...task, baseline: { ...component, requests: [] } }] }))
})
test("five paired repetitions alternate first side and preserve spread", () => {
  assert.deepEqual(Array.from({ length: 5 }, (_, index) => pairOrder(index)), [["baseline", "candidate"], ["candidate", "baseline"], ["baseline", "candidate"], ["candidate", "baseline"], ["baseline", "candidate"]])
  assert.deepEqual(spread([9, 1, 4, 3, 2]), { count: 5, min: 1, median: 3, max: 9 })
  assert.deepEqual(spread([2, 4]), { count: 2, min: 2, median: 3, max: 4 })
})
