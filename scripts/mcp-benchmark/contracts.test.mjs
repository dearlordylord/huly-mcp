import "./context-contracts.mjs"
import "./compact-contracts.mjs"
import assert from "node:assert/strict"
import { test } from "node:test"
import { Schema } from "effect"
import { measurementRegressions } from "./comparison.mjs"
import { loadFixture } from "./fixture.mjs"
import { parseEnvelope, parseMeasuredDefinitions, parseMeasuredToolResponse, parseToolResponse } from "./protocol.mjs"
import { assertSearchBudget } from "./search-scenarios.mjs"

import { schemaLookupBudget } from "./schema-lookup.mjs"
import { Report, StructuredMetric } from "./schemas.mjs"

const envelope = (result) => JSON.stringify({ jsonrpc: "2.0", id: "benchmark-1", result })

test("MCP methods reject malformed results before navigation", () => {
  assert.throws(() => parseEnvelope(envelope({ tools: [{ name: 1 }] }), "tools/list"))
  assert.throws(() => parseEnvelope(envelope({ content: "wrong" }), "tools/call"))
  assert.throws(() =>
    parseEnvelope(
      JSON.stringify({ jsonrpc: "2.0", id: "benchmark-1", error: { code: -1, message: "failure" } }),
      "tools/list"
    )
  )
})

test("discovery measurements preserve the original input schema key order", () => {
  const inputSchema = { properties: { query: { description: "Search", type: "string" } }, type: "object" }
  const raw = { tools: [{ name: "search_tools", description: "Search", inputSchema }] }
  const decoded = parseEnvelope(envelope(raw), "tools/list")
  assert.equal(JSON.stringify(parseMeasuredDefinitions(decoded.raw)[0].inputSchema), JSON.stringify(inputSchema))
})

test("tool contracts parse native and deferred payloads and preserve measured JSON", async () => {
  const { expected } = await loadFixture()
  const payload = expected.context.detail
  const raw = { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: { result: payload } }
  const decoded = parseEnvelope(envelope(raw), "tools/call")
  assert.equal(parseToolResponse(decoded.parsed, "get_issue", {}).structuredContent.result.identifier, "CTX-1")
  assert.deepEqual(decoded.raw, raw)
  assert.deepEqual(parseMeasuredToolResponse(decoded.raw), raw)
  const malformed = { ...decoded.parsed, structuredContent: { result: { ...payload, title: 12 } } }
  assert.throws(() => parseToolResponse(malformed, "get_issue", {}))
  assert.throws(() =>
    parseToolResponse(
      {
        ...decoded.parsed,
        structuredContent: { result: { toolName: "get_issue", result: malformed.structuredContent.result } }
      },
      "invoke_tool",
      { toolName: "get_issue" }
    )
  )
  assert.throws(() =>
    parseToolResponse(
      { ...decoded.parsed, structuredContent: { result: { matches: [{ name: 12 }] } } },
      "search_tools",
      {}
    )
  )
})

test("all recorded numeric measurement increases produce separate regressions", () => {
  const metric = { tokens: 1, utf8Bytes: 1 }
  const discovery = {
    namesDescriptionInput: metric,
    fullDefinitions: metric,
    count: 1,
    requestUtf8Bytes: 1,
    responseUtf8Bytes: 1
  }
  const counts = { discovery: 1, invocations: 1, sdkReads: 1, backendReads: 1, modelReads: 1 }
  const call = {
    label: "read",
    sdkReadCount: 1,
    backendReadCount: 1,
    modelReadCount: 1,
    requestUtf8Bytes: 1,
    responseUtf8Bytes: 1,
    textRepresentation: metric,
    structuredResult: { ...metric, sha256: "a".repeat(64) }
  }
  const path = {
    discoveryCalls: 1,
    invocationCalls: 1,
    backendReads: 1,
    sdkReads: 1,
    modelReads: 1,
    requestUtf8Bytes: 1,
    responseUtf8Bytes: 1,
    textTokens: 1,
    structuredResultTokens: 1,
    catalogTokens: 1,
    labels: ["read"]
  }
  const previous = {
    name: "test",
    discovery,
    counts,
    calls: [call],
    tasks: [{ task: "work", calls: 1, paths: { knownTool: path, coldDiscovery: path } }]
  }
  assert.deepEqual(measurementRegressions(previous, previous), [])
  const increase = (value) =>
    typeof value === "number"
      ? value + 1
      : Array.isArray(value)
        ? value.map(increase)
        : value !== null && typeof value === "object"
          ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, increase(entry)]))
          : value
  const regressions = measurementRegressions(increase(previous), previous)
  assert.equal(regressions.length, 42)
  assert.equal(new Set(regressions.map(({ label, metric }) => `${label}:${metric}`)).size, 42)
  assert.ok(regressions.every(({ before, after }) => before === 1 && after === 2))
})

test("serialized structured metrics require their digest", () => {
  const metrics = { utf8Bytes: 12, tokens: 3, sha256: "a".repeat(64) }
  assert.deepEqual(Schema.decodeUnknownSync(StructuredMetric)(metrics), metrics)
  assert.throws(() => Schema.decodeUnknownSync(StructuredMetric)({ utf8Bytes: 12, tokens: 3 }))
})

test("persisted report exposure rejects values outside production finite domains", () => {
  const parseExposure = Schema.decodeUnknownSync(
    Schema.fromJsonString(Report.fields.profiles.value.fields.discovery.fields.exposure)
  )
  const exposure = {
    configuredMode: "auto",
    resolvedMode: "proxy",
    clientKind: "codex",
    proxyOutputStrict: false,
    visibleToolCount: 3,
    nativeVisibleToolCount: 0,
    proxyCandidateToolCount: 10,
    proxyToolNames: ["search_tools", "get_tool_schema", "invoke_tool"]
  }
  assert.deepEqual(parseExposure(JSON.stringify(exposure)), exposure)
  for (const [field, value] of [
    ["clientKind", "unrecognized-client"],
    ["configuredMode", "invalid-mode"],
    ["resolvedMode", "auto"]
  ]) {
    assert.throws(() => parseExposure(JSON.stringify({ ...exposure, [field]: value })), undefined, field)
  }
  const parseProfile = Schema.decodeUnknownSync(
    Schema.fromJsonString(Report.fields.profiles.value.fields.discovery.fields.profile)
  )
  const profile = { name: "test", client: "codex", mode: "auto", strict: false, scoped: false }
  assert.deepEqual(parseProfile(JSON.stringify(profile)), profile)
  assert.throws(() => parseProfile(JSON.stringify({ ...profile, mode: "invalid-mode" })))
})

test("search budget rejects regressions above the exact fifty percent boundary", () => {
  const report = (tokens) => ({ profiles: [{ name: "auto-codex", gateMetrics: { searchMedianTokens: tokens } }] })
  assert.match(assertSearchBudget(report(50), report(100)), /minimum 0.5/u)
  assert.throws(() => assertSearchBudget(report(50.5), report(100)), /at least 50%/u)
  assert.throws(() => assertSearchBudget({ profiles: [] }, report(100)), /measurements required/u)
})


test("schema lookup budget requires the frozen sample and reports opt-in separately", () => {
  const calls = Array.from({ length: 5 }, (_, index) => ({
    label: `schema:tool-${index}`,
    arguments: { toolName: `tool-${index}` },
    structuredResult: { tokens: 100 }
  }))
  const baseline = { profiles: [{ name: "auto-codex", calls }] }
  const candidate = (tokens) => ({ profiles: [{ name: "auto-codex", calls: [
    ...calls.map((call) => ({ ...call, structuredResult: { tokens } })),
    ...calls.map((call) => ({ ...call, label: call.label.replace("schema:", "schema-output:") }))
  ] }] })
  assert.deepEqual(schemaLookupBudget(candidate(50), baseline).schemaLookup, {
    baselineMedianTokens: 100,
    defaultMedianTokens: 50,
    optInMedianTokens: 100,
    reduction: 0.5,
    calls: calls.map((call) => ({ name: call.arguments.toolName, baselineTokens: 100, defaultTokens: 50, optInTokens: 100 }))
  })
  assert.throws(() => schemaLookupBudget(candidate(51), baseline), /at least 50%/)
  assert.throws(() => schemaLookupBudget({ profiles: [{ name: "auto-codex", calls }] }, baseline), /missing default or opt-in/)
  assert.throws(() => schemaLookupBudget(candidate(50), { profiles: [{ name: "auto-codex", calls: calls.slice(1) }] }), /frozen five-tool/)
})

test("state selectors reject conflicts and unknown alternatives in native and proxy calls", async () => {
  const { makeRuntime, profiles } = await import("./runtime.mjs")
  const { fixture } = await loadFixture()
  for (const profile of profiles.slice(0, 2)) {
    const runtime = await makeRuntime(fixture, profile)
    try {
      const proxy = runtime.exposure.context.resolvedMode === "proxy"
      for (const selectors of [
        { state: "all", status: "Incoming" },
        { state: "open", statusCategory: "Active" },
        { state: "closed", status: "Shipped" },
        { state: "pending" }
      ]) {
        const args = { project: "BENCH", ...selectors }
        const result = await runtime.call(proxy ? "invoke_tool" : "list_issues",
          proxy ? { toolName: "list_issues", arguments: args } : args, { error: true })
        const text = JSON.stringify(result)
        for (const alternative of ["open", "closed", "all"]) assert.ok(text.includes(alternative))
      }
    } finally {
      await runtime.close()
    }
  }
})
