import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFile, writeFile } from "node:fs/promises"
import { Schema } from "effect"
import { toolRegistry } from "../../src/mcp/tools/index.js"
import { assertSearchBudget } from "./search-scenarios.mjs"
import { measurementRegressions } from "./comparison.mjs"
import { candidateScenarios } from "./candidate-scenarios.mjs"
import { loadFixture } from "./fixture.mjs"
import { assertEqual, assertSuccess, hash, tokenizerProvenance } from "./measure.mjs"
import { catalogFingerprint, makeRuntime, profiles } from "./runtime.mjs"
import { addPathAccounting, discoveryLabelsFor } from "./paths.mjs"
import { schemaLookupBudget } from "./schema-lookup.mjs"
import { packageVersions } from "./provenance.mjs"
import { Report } from "./schemas.mjs"
import { pairedListScenario, readScenarios, searchCases, summaryMetrics } from "./scenarios.mjs"

const defaultBaselinePath = "test/fixtures/mcp-benchmark/baseline-v1.json"
const jsonFile = async (path) => Schema.decodeUnknownSync(Schema.fromJsonString(Report))(await readFile(path, "utf8"))
const flags = Schema.decodeUnknownSync(Schema.Array(Schema.String))(process.argv.slice(2))
const baselinePath =
  flags.find((arg) => arg.startsWith("--baseline="))?.slice("--baseline=".length) ?? defaultBaselinePath
const output = flags.find((arg) => arg.startsWith("--output="))?.slice("--output=".length)
const negative = flags.find((arg) => arg.startsWith("--negative-control="))?.slice("--negative-control=".length)
const accepted = flags.every(
  (flag) =>
    ["--check", "--freeze", "--reviewed-baseline", "--emit-report"].includes(flag) ||
    flag.startsWith("--baseline=") ||
    flag.startsWith("--output=") ||
    flag.startsWith("--negative-control=")
)
assert.ok(
  negative === undefined ||
    ["wrong-fact", "missing-warning", "scope-leak", "unexpected-error", "missing-case"].includes(negative),
  "unknown negative control"
)
assert.ok(
  accepted,
  "Usage: bench:mcp [--check] [--output=path] [--negative-control=wrong-fact|missing-warning|scope-leak|unexpected-error|missing-case] or --freeze --reviewed-baseline"
)

const runBenchmark = async () => {
  const { fixture, expected, corpus, expectedSource } = await loadFixture()
  assert.equal(expected.searches.length, 17)
  assert.equal(expected.schemaTools.length, 5)
  for (const entry of [...expected.searches, ...expected.heldOut]) {
    for (const name of entry.acceptable) assert.ok(toolRegistry.tools.has(name), `unregistered expected tool ${name}`)
  }
  const result = {
    formatVersion: 1,
    control: "mcp-discovery-issue-reads-v1",
    provenance: {
      sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      catalogSha256: catalogFingerprint(),
      packageVersions: await packageVersions(),
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      tokenizer: tokenizerProvenance,
      fixtureSha256: hash(corpus),
      expectationSha256: hash(expectedSource),
      clientEvidence: "simulated client metadata through production exposure and dispatch, not real client sessions",
      timing: "not measured; deterministic serialization, token counts and SDK reads only"
    },
    profiles: []
  }
  for (const profile of profiles) {
    const runtime = await makeRuntime(fixture, profile, { fail: negative === "unexpected-error" })
    try {
      const discovery = await runtime.list()
      if (negative === "scope-leak" && profile.strict) {
        const call = runtime.call
        runtime.call = async (...args) => {
          const response = await call(...args)
          if (args[0] !== "search_tools") return response
          const result = {
            ...response.structuredContent.result,
            matches: [...response.structuredContent.result.matches, { name: "list_documents" }]
          }
          return {
            ...response,
            content: [{ type: "text", text: JSON.stringify(result) }],
            structuredContent: { result }
          }
        }
      }
      assert.equal(discovery.count, discovery.exposure.visibleToolCount, "production discovery/exposure parity")
      if (profile.name === "pinned-proxy") {
        assert.ok(
          discovery.listedNames.includes("list_issues") && discovery.listedNames.includes("get_issue"),
          "pinned native tools must be listed"
        )
        assert.ok(!discovery.listedNames.includes("list_comments"), "unpinned native tools must stay deferred")
        assert.ok(runtime.visibleNames.has("list_comments"), "non-strict pins must retain full proxy catalog")
      }
      assert.equal(discovery.exposure.resolvedMode, profile.name === "auto-claude-code" ? "native" : "proxy")
      let primary
      let heldOut
      if (runtime.exposure.context.resolvedMode === "proxy") {
        primary = await searchCases(runtime, expected.searches, "primary")
        heldOut = await searchCases(runtime, expected.heldOut, "held-out")
        for (const name of expected.schemaTools) {
          const visible = runtime.visibleNames.has(name)
          const response = await runtime.call(
            "get_tool_schema",
            { toolName: name },
            { label: `schema:${name}`, error: !visible }
          )
          if (!visible) continue
          const value = assertSuccess(response, `schema:${name}`)
          const definition = toolRegistry.tools.get(name)
          assert.equal(value.name, name)
          assert.equal(value.description, definition.description)
          assertEqual(value.inputSchema, definition.inputSchema, `schema:${name}: authoritative input schema`)
          assert.equal(Object.hasOwn(value, "outputSchema"), false, `schema:${name}: default omits output schema`)
        }
        const relationLabels = discoveryLabelsFor("list_issue_relations")
        assertSuccess(
          await runtime.call("search_tools", { query: "list_issue_relations" }, { label: relationLabels.search }),
          "context relation discovery"
        )
        assertSuccess(
          await runtime.call(
            "get_tool_schema",
            { toolName: "list_issue_relations" },
            { label: relationLabels.schema }
          ),
          "context relation schema"
        )
        if (profile.strict) {
          const hidden = await runtime.call(
            "get_tool_schema",
            { toolName: "list_documents" },
            { error: true, label: "scope:hidden-schema" }
          )
          assert.equal(hidden.isError, true)
          const hiddenInvoke = await runtime.call(
            "invoke_tool",
            { toolName: "list_documents", arguments: {} },
            { error: true, label: "scope:hidden-invoke" }
          )
          assert.equal(hiddenInvoke.isError, true)
        }
      }
      const actualExpected =
        negative === "wrong-fact"
          ? { ...expected, openIds: ["planted-wrong-id", ...expected.openIds.slice(1)] }
          : expected
      const originalCall = runtime.call
      if (negative === "missing-warning")
        runtime.call = async (...args) => {
          const response = await originalCall(...args)
          return response.structuredContent?.warnings === undefined
            ? response
            : { ...response, structuredContent: { result: response.structuredContent.result } }
        }
      const tasks = await readScenarios(runtime, actualExpected)
      if (profile.name === "auto-claude-code") tasks.push(await pairedListScenario(runtime, expected))
      if (negative === "missing-case") runtime.calls.pop()
      const historicalInvocationCount = runtime.calls.filter((call) => call.kind === "invocation").length
      for (const scenario of candidateScenarios) tasks.push(...await scenario(runtime, expected))

      const expectedReadCalls = profile.name === "auto-claude-code" ? 13 : 12
      assert.equal(
        historicalInvocationCount - (profile.strict ? 1 : 0),
        expectedReadCalls,
        "required invocation inventory"
      )
      result.profiles.push({
        name: profile.name,
        discovery,
        ...(primary === undefined ? {} : { recall: [primary, heldOut] }),
        tasks: addPathAccounting(tasks, runtime.calls, discovery),
        calls: runtime.calls,
        counts: {
          discovery: runtime.calls.filter((call) => call.kind === "discovery").length + 1,
          invocations: runtime.calls.filter((call) => call.kind === "invocation").length,
          sdkReads: runtime.calls.reduce((sum, call) => sum + call.sdkReadCount, 0),
          modelReads: runtime.calls.reduce((sum, call) => sum + call.modelReadCount, 0),
          backendReads: runtime.calls.reduce((sum, call) => sum + call.backendReadCount, 0)
        },
        ...(profile.name === "auto-codex" ? { gateMetrics: summaryMetrics(runtime.calls) } : {})
      })
    } finally {
      await runtime.close()
    }
  }
  return Schema.decodeUnknownSync(Report)(result)
}

const compareBaseline = (candidate, baseline) => {
  assertEqual(
    candidate.provenance.fixtureSha256,
    baseline.provenance.fixtureSha256,
    "historical fixture changed; add a version instead"
  )
  assertEqual(
    candidate.provenance.expectationSha256,
    baseline.provenance.expectationSha256,
    "historical expected facts changed; explicit review required"
  )
  assertEqual(candidate.provenance.tokenizer, baseline.provenance.tokenizer, "tokenizer implementation or data changed")
  const regressions = []
  for (const oldProfile of baseline.profiles) {
    const current = candidate.profiles.find((profile) => profile.name === oldProfile.name)
    assert.ok(current, `missing profile ${oldProfile.name}`)
    for (const oldSet of oldProfile.recall ?? []) {
      const currentSet = current.recall.find((set) => set.set === oldSet.set)
      assert.equal(currentSet.top5.total, oldSet.top5.total, "recall denominator changed")
      assert.ok(currentSet.top5.hits >= oldSet.top5.hits, `top-five recall regressed ${oldProfile.name}:${oldSet.set}`)
    }
    regressions.push(...measurementRegressions(current, oldProfile))
  }
  return { regressions, budgets: JSON.stringify({ search: assertSearchBudget(candidate, baseline), ...schemaLookupBudget(candidate, baseline) }), verified: true }
}

const main = async () => {
  const candidate = await runBenchmark()
  if (flags.includes("--freeze")) {
    assert.ok(flags.includes("--reviewed-baseline"), "baseline freeze requires explicit review")
    await writeFile(baselinePath, `${JSON.stringify(candidate, null, 2)}\n`, { flag: "wx" })
  }
  if (flags.includes("--check")) {
    const repeated = Schema.decodeUnknownSync(Schema.fromJsonString(Report))(
      execFileSync(process.execPath, [process.argv[1], "--emit-report"], { encoding: "utf8", maxBuffer: 20_000_000 })
    )
    assertEqual(candidate, repeated, "two clean runs disagree on deterministic measurements")
    candidate.comparison = compareBaseline(candidate, await jsonFile(baselinePath))
  }
  if (output !== undefined) await writeFile(output, `${JSON.stringify(candidate, null, 2)}\n`)
  if (flags.includes("--emit-report")) {
    process.stdout.write(`${JSON.stringify(candidate)}\n`)
    return
  }
  process.stdout.write(
    `${JSON.stringify({ control: candidate.control, profiles: candidate.profiles.map(({ name, counts, gateMetrics }) => ({ name, counts, ...(gateMetrics === undefined ? {} : { gateMetrics }) })), comparison: candidate.comparison ?? null })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? String(error)}\n`)
  process.exitCode = 1
})
