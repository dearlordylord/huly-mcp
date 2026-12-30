import assert from "node:assert/strict"
import { Context, Effect, Exit, Layer, References, Schema } from "effect"
import { McpProtocol } from "effect/ai"
import * as McpServer from "effect/ai/McpServer"
import * as HttpRouter from "effect/http/HttpRouter"
import { sanitizeHulyRuntimeConfigFromEnv } from "../../src/config/config.js"
import { HulyClient } from "../../src/huly/client.js"
import { HulyStorageClient } from "../../src/huly/storage.js"
import { makeEffectMcpRegistry } from "../../src/mcp/effect-ai-registry.js"
import { buildHulyContext, parseToolsets } from "../../src/mcp/huly-context-tool.js"
import { resolveProtocolExposure } from "../../src/mcp/protocol-tool-exposure.js"
import { createScopedRegistryFrom, toolRegistry } from "../../src/mcp/tools/index.js"
import { makeToolCategory } from "../../src/mcp/tools/registry.js"
import { createNoopTelemetry } from "../../src/telemetry/noop.js"
import { makeFixturePort } from "./fixture.mjs"
import { hash, makeMeasure } from "./measure.mjs"

export const profiles = [
  { name: "auto-codex", client: "codex-cli", mode: "auto", strict: false, scoped: false },
  { name: "auto-claude-code", client: "claude-code", mode: "auto", strict: false, scoped: false },
  { name: "pinned-proxy", client: "codex-cli", mode: "auto", strict: false, scoped: true },
  { name: "strict-issues", client: "codex-cli", mode: "auto", strict: true, scoped: true }
]
export const catalogFingerprint = () => hash(JSON.stringify(toolRegistry.definitions))
export const makeRuntime = async (fixture, profile, { fail = false } = {}) => {
  const port = makeFixturePort(fixture, { fail })
  const context = await Effect.runPromise(
    Layer.build(Layer.merge(port.layer, HulyStorageClient.testLayer({}))).pipe(Effect.scoped)
  )
  const clients = {
    hulyClient: Context.get(context, HulyClient),
    storageClient: Context.get(context, HulyStorageClient)
  }
  const scoped = createScopedRegistryFrom(toolRegistry, {
    filteringActive: profile.scoped,
    categories: new Set(profile.strict ? [makeToolCategory("issues")] : []),
    toolNames: new Set(profile.strict ? ["list_comments", "list_issue_relations"] : ["list_issues", "get_issue"])
  })
  const registries = { fullRegistry: toolRegistry, scopedNativeRegistry: scoped }
  const exposureOptions = {
    exposureConfig: { configuredMode: profile.mode, proxyOutputStrict: profile.strict },
    toolScopeFilteringActive: profile.scoped,
    currentClientInfo: () => ({ name: profile.client, version: "benchmark-v1" })
  }
  const exposure = resolveProtocolExposure(registries, exposureOptions)
  const adapter = makeEffectMcpRegistry({
    resolveClients: async () => Exit.succeed(clients),
    telemetry: createNoopTelemetry(),
    registry: registries,
    exposureOptions,
    getHulyContext: (toolExposure) =>
      Effect.succeed(
        buildHulyContext(
          { transport: "stdio" },
          toolRegistry,
          parseToolsets(undefined, () => {}),
          sanitizeHulyRuntimeConfigFromEnv({}),
          toolExposure
        )
      ),
    fetchLatestVersion: async () => "offline"
  })
  const app = HttpRouter.toWebHandler(
    McpServer.layerHttpRequestScoped({
      name: "huly-mcp-offline-benchmark",
      version: "1",
      path: "/mcp",
      protocols: [McpProtocol.v2026_07_28],
      registrations: adapter.layer
    }),
    { disableLogger: true }
  )
  const { size, wire } = makeMeasure()
  const calls = []
  const meta = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": {},
    "io.modelcontextprotocol/clientInfo": { name: profile.client, version: "benchmark-v1" }
  }
  const request = async (method, params) => {
    const actualParams = { ...params, _meta: meta }
    const envelope = { jsonrpc: "2.0", id: "benchmark-1", method, params: actualParams }
    const response = await app.handler(
      new Request("http://benchmark.invalid/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": method,
          ...(method === "tools/call" ? { "mcp-name": params.name } : {})
        },
        body: JSON.stringify(envelope)
      }),
      Context.make(References.MinimumLogLevel, "None")
    )
    assert.equal(response.status, 200, `HTTP protocol boundary ${method}`)
    const decoded = Schema.decodeUnknownSync(
      Schema.fromJsonString(
        Schema.Struct({
          jsonrpc: Schema.Literal("2.0"),
          id: Schema.String,
          result: Schema.Record(Schema.String, Schema.Json)
        })
      )
    )(await response.text())
    assert.equal(decoded.id, "benchmark-1")
    return { result: decoded.result, params: actualParams }
  }
  const call = async (name, args, { error = false, label = name } = {}) => {
    const before = port.reads.length
    const { result: response, params } = await request("tools/call", { name, arguments: args })
    assert.equal(response.isError === true, error, `${label}: unexpected error state ${JSON.stringify(response)}`)
    const structured = response.structuredContent?.result
    calls.push({
      label,
      name,
      arguments: args,
      kind: ["search_tools", "get_tool_schema", "list_tool_categories"].includes(name) ? "discovery" : "invocation",
      sdkReads: port.reads.slice(before),
      sdkReadCount: port.reads.length - before,
      modelReadCount: port.reads.slice(before).filter((read) => read.method === "findAllInModel").length,
      backendReadCount: port.reads.slice(before).filter((read) => read.method !== "findAllInModel").length,
      ...wire("tools/call", params, response),
      textRepresentation: size(response.content),
      ...(structured === undefined
        ? {}
        : { structuredResult: size(structured), structuredSha256: hash(JSON.stringify(structured)) }),
      warningCodes: (response.structuredContent?.warnings ?? []).map((warning) => warning.code),
      isError: response.isError === true
    })
    return response
  }
  const list = async () => {
    const { result, params } = await request("tools/list", {})
    const tools = result.tools
    return {
      profile,
      exposure: exposure.context,
      listedNames: tools.map((tool) => tool.name),
      count: tools.length,
      namesDescriptionInput: size(
        tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))
      ),
      fullDefinitions: size(result),
      ...wire("tools/list", params, result)
    }
  }
  return {
    call,
    calls,
    list,
    close: app.dispose,
    exposure,
    visibleNames: new Set(exposure.proxyCandidateRegistry.definitions.map((tool) => tool.name))
  }
}
