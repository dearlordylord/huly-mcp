import assert from "node:assert/strict"
import { test } from "node:test"
import { readFile } from "node:fs/promises"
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

test("paired report encodes accepted observations and retains every failure variant", async () => {
  const { encodePairedReport } = await import("./paired-report.mjs")
  const baseline = Schema.decodeUnknownSync(Schema.fromJsonString((await import("./schemas.mjs")).Report))(await readFile(new URL("../../test/fixtures/mcp-benchmark/baseline-v1.json", import.meta.url), "utf8"))
  const measurement = baseline.profiles[0]
  const sha = "a".repeat(64)
  const source = { sourceRevision: "b".repeat(40), sourceFiles: { "src/index.ts": sha }, status: "" }
  const report = {
    version: 1, advisory: "Offline observations only", repetitions: 5, accepted: true,
    provenance: { baseline: { ...source, evidence: "verified Git objects" }, candidate: source, harnessHashes: { "paired.mjs": sha }, controlHashes: { "corpus.json": sha }, manifestSha256: sha, packageVersions: { effect: "4.1.7" }, node: "24", platform: "linux", arch: "arm64", bundles: { baseline: sha, candidate: sha } },
    pairs: [{ repetition: 0, order: pairOrder(0), observations: [{ side: "baseline", tasks: [{ task: "detail", profile: "auto-codex", verified: true, coldTiming: [], timing: [{ method: "tools/call", elapsedNanos: "123", received: true, status: 200 }], discovery: measurement.discovery, calls: measurement.calls }] }] }], failures: [],
    summaries: [{ task: "detail", profile: "auto-codex", side: "baseline", unit: "milliseconds", count: 1, min: 0.000123, median: 0.000123, max: 0.000123 }]
  }
  assert.deepEqual(JSON.parse(encodePairedReport(report)), report)
  const { bundles, ...unbundled } = report.provenance
  const failed = { ...report, accepted: false, provenance: unbundled, failures: [
    { repetition: 0, side: "baseline", status: null, signal: "SIGKILL", error: "timeout", stderr: null },
    { repetition: 0, side: "candidate", status: 1, signal: null, error: "worker failure", stderr: "failure detail" },
    { repetition: 1, side: "candidate", task: "detail", error: "fact mismatch" },
    { phase: "paired driver", error: "source changed during observations" }
  ] }
  assert.deepEqual(JSON.parse(encodePairedReport(failed)), failed)
  for (const malformed of [
    { ...failed, accepted: true },
    { ...report, provenance: { ...report.provenance, manifestSha256: "invalid" } },
    { ...report, summaries: [{ ...report.summaries[0], unit: "nanoseconds" }] },
    { ...report, summaries: [{ ...report.summaries[0], median: Infinity }] },
    { ...failed, failures: [{ repetition: -1, side: "candidate", task: "detail", error: "bad" }] },
    { ...report, pairs: [{ ...report.pairs[0], observations: [{ side: "baseline", tasks: [{ ...report.pairs[0].observations[0].tasks[0], calls: [{}] }] }] }] }
  ]) assert.throws(() => encodePairedReport(malformed))
})
