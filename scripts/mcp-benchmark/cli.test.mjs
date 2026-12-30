import assert from "node:assert/strict"
import { test } from "node:test"
import { readFile } from "node:fs/promises"
import { Schema } from "effect"
import { CliManifest, CliPairedReport, encodeCliPairedReport } from "./cli-contracts.mjs"
import { makeCliRuntime, verifyCliPresentation } from "./cli-runtime.mjs"
import { observeCliTasks } from "./cli-worker.mjs"
import { loadFixture } from "./fixture.mjs"
import { tokenizerProvenance } from "./measure.mjs"
import { pairOrder } from "./paired-tasks.mjs"

const loadManifest = async () => Schema.decodeUnknownSync(Schema.fromJsonString(CliManifest))(
  await readFile("test/fixtures/mcp-benchmark/cli-paired-tasks-v1.json", "utf8"), { onExcessProperty: "error" }
)

test("CLI control requires all five tasks in human and JSON and keeps historical supported argv", async () => {
  const manifest = await loadManifest()
  assert.equal(manifest.tasks.length, 10)
  for (const incomplete of [manifest.tasks.slice(1), manifest.tasks.filter(task => task.profile === "json"), [...manifest.tasks.slice(1), manifest.tasks[1]]]) {
    assert.throws(() => Schema.decodeUnknownSync(CliManifest)({ ...manifest, tasks: incomplete }), /both human and json/)
  }
  for (const task of manifest.tasks) {
    for (const request of task.baseline.requests) {
      assert.ok(!request.argv.some(arg => ["--state", "--view", "context"].includes(arg)))
      assert.ok(!Object.hasOwn(request.arguments, "state") && !Object.hasOwn(request.arguments, "view"))
    }
    assert.equal(task.baseline.requests.length, ["open", "assigned-open"].includes(task.task) ? 3 : task.task === "working-context" ? 4 : 1)
    assert.equal(task.candidate.requests.length, 1)
    for (const side of ["baseline", "candidate"]) {
      for (const request of task[side].requests) assert.equal(request.argv.includes("--json"), task.profile === "json")
    }
  }
})

test("real production CLI parser, shared operations and renderer preserve all controlled facts and formats", async () => {
  const manifest = await loadManifest()
  const { fixture } = await loadFixture()
  const observations = []
  for (const side of ["baseline", "candidate"]) {
    const observation = await observeCliTasks(manifest, side, fixture)
    observations.push(observation)
    assert.deepEqual(observation.tasks.filter(task => !task.verified).map(task => task.error), [])
    for (const task of observation.tasks) {
      assert.ok(task.totals.commandCount > 0 && task.totals.backendReads > 0)
      assert.equal(task.totals.sdkReads, task.totals.backendReads + task.totals.modelReads)
      assert.ok(task.totals.argvUtf8Bytes > 0 && task.totals.stdoutUtf8Bytes > 0 && task.totals.stdoutTokens > 0)
      assert.ok(task.timing.every(sample => sample.received && Number(sample.elapsedNanos) > 0))
      assert.equal(task.presentation.kind, task.profile)
      if (task.profile === "human") assert.match(task.presentation.equivalence, /unscored/)
      for (const call of task.calls) {
        assert.equal(call.stdout, call.writes.join(""))
        assert.equal(call.stdoutSize.utf8Bytes, Buffer.byteLength(call.stdout))
        assert.equal(call.argvSerialized.utf8Bytes, Buffer.byteLength(JSON.stringify(call.argv)))
        assert.equal(call.sdkReadCount, call.sdkReads.length)
      }
    }
  }
  const candidate = observations.find(observation => observation.side === "candidate")
  const humanContext = candidate.tasks.find(task => task.task === "working-context" && task.profile === "human").calls[0]
  const jsonContext = candidate.tasks.find(task => task.task === "working-context" && task.profile === "json").calls[0]
  const contextRequest = manifest.tasks.find(task => task.task === "working-context" && task.profile === "human").candidate.requests[0]
  const contextSuccess = JSON.parse(jsonContext.stdout)
  assert.throws(() => verifyCliPresentation(contextRequest, "human", contextSuccess, humanContext.stdout.replace(contextSuccess.warnings[0].message, "")), /human warning missing/)
  assert.throws(() => verifyCliPresentation(contextRequest, "json", { ...contextSuccess, warnings: [] }, jsonContext.stdout), /warnings/)
  const sha = "a".repeat(64)
  const source = { sourceRevision: "b".repeat(40), sourceFiles: [{ path: "packages/huly-cli/src/runner.ts", sha256: sha }], status: "" }
  const report = { version: 2, advisory: "Offline observations only", repetitions: 5, accepted: true,
    provenance: { baseline: source, candidate: source, harnessHashes: { "cli-worker.mjs": sha }, controlHashes: { "corpus.json": sha }, manifestSha256: sha, packageVersions: { effect: "4.1.7" }, node: "24", platform: "linux", arch: "arm64", bundles: { baseline: sha, candidate: sha }, tokenizer: tokenizerProvenance, encodingModuleSha256: sha },
    pairs: Array.from({ length: 5 }, (_, repetition) => ({ repetition, order: pairOrder(repetition), observations })), failures: [], summaries: [] }
  assert.deepEqual(Schema.decodeUnknownSync(Schema.fromJsonString(CliPairedReport))(encodeCliPairedReport(report)), report)
  assert.throws(() => encodeCliPairedReport({ ...report, pairs: report.pairs.slice(1) }), /every repetition/)
  const incomplete = { ...report, pairs: report.pairs.map(pair => ({ ...pair, observations: pair.observations.map(observation => ({ ...observation, tasks: observation.tasks.filter(task => task.profile === "json") })) })) }
  assert.throws(() => encodeCliPairedReport(incomplete), /both human and json/)
  const failed = { ...report, accepted: false, pairs: [], failures: [
    { repetition: 0, side: "baseline", status: null, signal: "SIGKILL", error: "timeout", stderr: null },
    { repetition: 1, side: "candidate", task: "open", error: "missing fact" },
    { phase: "paired driver", error: "source changed" }
  ] }
  assert.deepEqual(JSON.parse(encodeCliPairedReport(failed)), failed)
  assert.throws(() => encodeCliPairedReport({ ...failed, accepted: true }))
})

test("wrong facts, warning loss, wrong JSON body, empty human output and failed operations cannot count", async () => {
  const manifest = await loadManifest()
  const { fixture } = await loadFixture()
  const known = manifest.tasks.find(task => task.task === "known-issue-detail" && task.profile === "json")
  const bad = { ...known, expectedFacts: { detail: { ...known.expectedFacts.detail, title: "wrong title" } } }
  const observation = await observeCliTasks({ ...manifest, tasks: [bad] }, "candidate", fixture)
  assert.equal(observation.tasks[0].verified, false)
  assert.ok(!Object.hasOwn(observation.tasks[0], "totals"))
  assert.match(observation.tasks[0].error, /candidate:detail/)
  const failed = await observeCliTasks({ ...manifest, tasks: [known] }, "candidate", fixture, { fail: true })
  assert.equal(failed.tasks[0].verified, false)
  assert.ok(failed.tasks[0].timing.some(sample => !sample.received))
  const detailRequest = known.candidate.requests[0]
  const detailSuccess = { result: known.expectedFacts.detail, warnings: [] }
  assert.throws(() => verifyCliPresentation({ ...detailRequest, warnings: ["missing-warning"] }, "json", detailSuccess, JSON.stringify(detailSuccess.result)), /warnings/)
  assert.throws(() => verifyCliPresentation(detailRequest, "json", detailSuccess, JSON.stringify({ ...detailSuccess.result, title: "wrong" })), /JSON output facts/)
  assert.throws(() => verifyCliPresentation(detailRequest, "json", detailSuccess, JSON.stringify({ ...detailSuccess.result, unexpected: "extra field" })), /unexpected/)
  assert.throws(() => verifyCliPresentation(detailRequest, "human", detailSuccess, ""), /empty human/)
  const humanRequest = manifest.tasks.find(task => task.task === "known-issue-detail" && task.profile === "human").candidate.requests[0]
  assert.throws(() => verifyCliPresentation(humanRequest, "human", detailSuccess, "unrelated output\n"), /human projection/)
})

test("timing spans production parse, execution and complete rendering; failed parse is retained", async () => {
  const manifest = await loadManifest()
  const { fixture } = await loadFixture()
  let tick = 0n
  const runtime = await makeCliRuntime(fixture, { now: () => { tick += 100n; return tick } })
  const task = manifest.tasks.find(task => task.task === "known-issue-detail" && task.profile === "human")
  await runtime.call(task.candidate.requests[0], "human")
  assert.equal(runtime.timing[0].elapsedNanos, "100")
  assert.equal(runtime.calls[0].stdout, "labels:\nNo results.\n")
  const invalid = { ...task.candidate.requests[0], argv: ["issues", "get", "CTX", "CTX-1", "--invented-option"] }
  await assert.rejects(runtime.call(invalid, "human"))
  assert.equal(runtime.timing[1].received, false)
  assert.equal(runtime.calls.length, 1)
  assert.equal(runtime.failedCommands.length, 1)
  assert.match(runtime.failedCommands[0].stdout + runtime.failedCommands[0].stderr, /USAGE/)
})
