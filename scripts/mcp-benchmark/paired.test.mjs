import assert from "node:assert/strict"
import { test } from "node:test"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { baselineSourcePlugin } from "./baseline-source.mjs"
import { Schema } from "effect"
import { loadFixture } from "./fixture.mjs"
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
  const source = { sourceRevision: "b".repeat(40), sourceFiles: [{ path: "src/index.ts", sha256: sha }], status: "" }
  const report = {
    version: 2, advisory: "Offline observations only", repetitions: 5, accepted: true,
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

test("collected facts compare complete merged arrays and newest full bodies", () => {
  const rows = [{ id: "new", modifiedOn: 3, body: "complete new body" }, { id: "middle", modifiedOn: 2, body: "complete middle body" }, { id: "old", modifiedOn: 1, body: "complete old body" }]
  const collected = { ...task, expectedFacts: { rows }, baseline: { ...component, facts: { rows: { sources: [{ call: 0, path: ["rows"] }, { call: 1, path: ["rows"] }, { call: 2, path: ["rows"] }], orderBy: { field: "modifiedOn", direction: "descending" } } } } }
  const responses = [{ rows: [rows[2]] }, { rows: [rows[0]] }, { rows: [rows[1]] }]
  checkFacts(collected, "baseline", responses)
  for (const wrong of [
    [{ rows: [] }, responses[1], responses[2]],
    [{ rows: [rows[2], rows[2]] }, responses[1], responses[2]],
    [responses[0], { rows: [{ ...rows[0], body: "truncated" }] }, responses[2]],
    [responses[0], { rows: [{ ...rows[0], unexpected: true }] }, responses[2]],
    [responses[0], { rows: {} }, responses[2]]
  ]) assert.throws(() => checkFacts(collected, "baseline", wrong))
  const bounded = { ...task, expectedFacts: { rows: rows.slice(0, 2).toReversed().map(({ id, body }) => ({ id, body })) }, baseline: { ...component, facts: { rows: { sources: [{ call: 0, path: ["rows"] }], tail: 2, fields: ["id", "body"] } } } }
  checkFacts(bounded, "baseline", [{ rows: rows.toReversed() }])
  assert.throws(() => checkFacts(bounded, "baseline", [{ rows }]))
  assert.throws(() => checkFacts(bounded, "baseline", [{ rows: [null] }]), /projection requires/)
  const exact = { ...bounded, expectedFacts: { rows }, baseline: { ...component, facts: { rows: { sources: [{ call: 0, path: ["rows"] }] } } } }
  checkFacts(exact, "baseline", [{ rows }])
  assert.throws(() => checkFacts(exact, "baseline", [{ rows: rows.toReversed() }]))
})

test("fact sources reject malformed or ambiguous collection instructions", () => {
  for (const source of [
    { sources: [] }, { sources: [{ call: -1, path: [] }] },
    { sources: [{ call: 0, path: [] }], tail: 0 },
    { sources: [{ call: 0, path: [] }], fields: [] },
    { sources: [{ call: 0, path: [] }], orderBy: { field: "id", direction: "sideways" } },
    { call: 0, path: [], sources: [{ call: 0, path: [] }] },
    { call: 0, path: [], unexpected: true }
  ]) assert.throws(() => checkFacts({ ...task, baseline: { ...component, facts: { id: source } } }, "baseline", [[]]))
})

test("expanded manifest keeps complete independent facts and production invocation paths", async () => {
  const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(TaskManifest))(await readFile(new URL("../../test/fixtures/mcp-benchmark/paired-tasks-v1.json", import.meta.url), "utf8"), { onExcessProperty: "error" })
  const { expected } = await loadFixture()
  assert.equal(manifest.tasks.length, 29)
  const compact = row => Object.fromEntries(["issueId", "identifier", "title", "status", "priority", "assignee"].filter(field => Object.hasOwn(row, field)).map(field => [field, row[field]]))
  for (const profile of ["auto-codex", "auto-claude-code", "pinned-proxy", "strict-issues"]) {
    const tasks = manifest.tasks.filter(task => task.profile === profile)
    assert.deepEqual(tasks.map(task => task.task), [...(profile === "auto-claude-code" ? [] : ["discover-known-issue", "schema-default", "schema-output-opt-in"]), "open", "assigned-open", "known-issue-detail", "compact-list-30", "working-context"])
    for (const task of tasks) {
      if (task.task === "open" || task.task === "assigned-open") {
        const ids = task.task === "open" ? expected.openIds : expected.assignedOpenIds
        assert.deepEqual(task.expectedFacts.rows, ids.map(id => expected.summaryRows.find(row => row.issueId === id)))
        assert.equal(task.baseline.requests.length, 3)
        assert.equal(task.candidate.requests.length, 1)
      }
      if (task.task === "known-issue-detail") {
        assert.deepEqual(task.expectedFacts.detail, expected.context.detail)
        assert.equal(task.baseline.requests.length, 1)
        assert.equal(task.candidate.requests.length, 1)
      }
      if (task.task === "working-context") {
        assert.equal(task.baseline.requests.length, 4)
        assert.equal(task.candidate.requests.length, 1)
        assert.deepEqual(task.expectedFacts.comments, expected.context.commentFacts.slice(-10))
        assert.deepEqual(task.expectedFacts.children, expected.context.childFacts.map(compact))
        for (const [group, rows] of Object.entries(expected.context.relationFacts)) assert.deepEqual(task.expectedFacts[group], rows)
        assert.match(task.gap, /oldest ten of fifteen/)
      }
      for (const side of ["baseline", "candidate"]) for (const request of task[side].requests) {
        const name = request.name === "invoke_tool" ? request.arguments.toolName : request.name
        if (["search_tools", "get_tool_schema"].includes(name)) continue
        const proxy = ["auto-codex", "strict-issues"].includes(profile) || (profile === "pinned-proxy" && !["list_issues", "get_issue"].includes(name))
        assert.equal(request.name, proxy ? "invoke_tool" : name)
        assert.equal(request.error, false)
        if (name === "list_comments") assert.equal((proxy ? request.arguments.arguments : request.arguments).limit, 50)
      }
    }
  }
})


test("baseline bundle canonicalizes aliased roots and keeps old production with current observer contracts", async () => {
  const { build } = createRequire(import.meta.url)("esbuild")
  const directory = await mkdtemp(path.join(tmpdir(), "paired-source-"))
  const root = path.join(directory, "candidate")
  const baselineRoot = path.join(directory, "baseline")
  const put = async (tree, file, text) => {
    const target = path.join(tree, file)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, text)
  }
  try {
    for (const [tree, marker] of [[root, "candidate"], [baselineRoot, "baseline"]]) {
      await put(tree, "src/service.ts", `export class Service {}; export const marker = "${marker}"`)
      await put(tree, "src/production.ts", 'export { Service, marker } from "./service.js"')
      await put(tree, "packages/huly-cli/src/catalog.ts", `export const cliMarker = "${marker}-cli"`)
    }
    await put(root, "src/new-contract.ts", 'export const contract = "current-only-contract"')
    await put(root, "scripts/mcp-benchmark/protocol.mjs", 'export { contract } from "../../src/new-contract.js"')
    await put(root, "scripts/mcp-benchmark/fixture.mjs", 'export { Service } from "../../src/service.js"')
    await put(root, "scripts/mcp-benchmark/runtime.mjs", 'export { Service, marker } from "../../src/production.js"; export { cliMarker } from "../../packages/huly-cli/src/catalog.js"')
    const entry = path.join(root, "scripts/mcp-benchmark/entry.mjs")
    await put(root, "scripts/mcp-benchmark/entry.mjs", `
      import { contract } from "./protocol.mjs"
      import { Service as FixtureService } from "./fixture.mjs"
      import { Service, marker, cliMarker } from "./runtime.mjs"
      export const observation = { contract, marker, cliMarker, sameService: Service === FixtureService }
    `)
    const rootAlias = path.join(directory, "candidate-alias")
    const baselineAlias = path.join(directory, "baseline-alias")
    await symlink(root, rootAlias, "dir")
    await symlink(baselineRoot, baselineAlias, "dir")
    const outfile = path.join(directory, "baseline.cjs")
    const bundle = async () => build({ entryPoints: [entry], outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent", plugins: [baselineSourcePlugin({ root: rootAlias, baselineRoot: baselineAlias })] })
    await bundle()
    assert.deepEqual(createRequire(import.meta.url)(outfile).observation, { contract: "current-only-contract", marker: "baseline", cliMarker: "baseline-cli", sameService: true })
    await put(root, "packages/huly-cli/src/new-cli.ts", 'export const newCli = "current-only-cli"')
    await put(root, "scripts/mcp-benchmark/runtime.mjs", 'export { Service, marker } from "../../src/production.js"; export { cliMarker } from "../../packages/huly-cli/src/catalog.js"; export { newCli } from "../../packages/huly-cli/src/new-cli.js"')
    await assert.rejects(bundle, /Cannot read file.*baseline.*new-cli/)
    await put(root, "scripts/mcp-benchmark/runtime.mjs", 'export { Service, marker } from "../../src/production.js"; export { cliMarker } from "../../packages/huly-cli/src/catalog.js"; export { contract } from "../../src/new-contract.js"')
    await assert.rejects(bundle, /Cannot read file.*baseline.*new-contract/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
