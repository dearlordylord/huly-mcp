import { spawn } from "node:child_process"

import { Client, type Transport } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { Schema } from "effect"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { toolRegistry } from "../../src/mcp/tools/index.js"
import { GetToolSchemaResultSchema } from "../../src/mcp/proxy-tools.js"
import { buildIsolatedStdioServer } from "../helpers/stdio-build.js"
import { testStdioEnvironment } from "../helpers/stdio-environment.js"

const protocolVersion = "2026-07-28"
const legacyProtocolVersion = "2025-06-18"

let builtServerPath: string
let cleanupBuild: (() => Promise<void>) | undefined
const SPAWNED_PROCESS_TEST_TIMEOUT_MS = 15_000
const JsonRpcResponseSchema = Schema.Struct({
  jsonrpc: Schema.Literal("2.0"),
  id: Schema.NullOr(Schema.Union([Schema.String, Schema.Number])),
  result: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  error: Schema.optionalKey(
    Schema.Struct({ code: Schema.Number, message: Schema.String, data: Schema.optionalKey(Schema.Unknown) })
  )
})
type JsonRpcResponse = Schema.Schema.Type<typeof JsonRpcResponseSchema>
type JsonRpcMessage = Parameters<Transport["send"]>[0]
const parseJsonRpcResponse = Schema.decodeUnknownSync(Schema.fromJsonString(JsonRpcResponseSchema))
const JsonRpcNotificationSchema = Schema.Struct({
  jsonrpc: Schema.Literal("2.0"),
  method: Schema.String,
  params: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown))
})
const parseIncomingMessage = Schema.decodeUnknownSync(Schema.Union([JsonRpcResponseSchema, JsonRpcNotificationSchema]))

const sendAndReceive = (transport: Transport, message: JsonRpcMessage): Promise<JsonRpcResponse> =>
  new Promise((resolve, reject) => {
    transport.onmessage = (response) => {
      try {
        const parsed = parseIncomingMessage(response)
        if (!("id" in parsed)) return
        if ("id" in message && parsed.id === message.id) resolve(parsed)
      } catch (error) {
        reject(error)
      }
    }
    void transport.send(message).catch(reject)
  })

const meta = {
  "io.modelcontextprotocol/protocolVersion": protocolVersion,
  "io.modelcontextprotocol/clientCapabilities": {},
  "io.modelcontextprotocol/clientInfo": { name: "stdio-test", version: "1.0.0" }
}

describe("MCP 2026-07-28 stdio transport with 2025 compatibility", () => {
  it("matches responses by ID while allowing notifications and other in-flight responses", async () => {
    const transport: Transport = {
      start: async () => {},
      close: async () => {},
      send: async () => {
        transport.onmessage?.({ jsonrpc: "2.0", method: "notifications/tools/list_changed" })
        transport.onmessage?.({ jsonrpc: "2.0", id: 99, result: {} })
        transport.onmessage?.({ jsonrpc: "2.0", id: 1, result: { accepted: true } })
      }
    }
    expect((await sendAndReceive(transport, { jsonrpc: "2.0", id: 1, method: "initialize" })).result).toEqual({
      accepted: true
    })
  })
  beforeAll(async () => {
    const build = await buildIsolatedStdioServer(SPAWNED_PROCESS_TEST_TIMEOUT_MS)
    builtServerPath = build.path
    cleanupBuild = build.cleanup
  })
  afterAll(async () => {
    await cleanupBuild?.()
  })

  it(
    "connects the released SDK client to the spawned built command",
    { timeout: SPAWNED_PROCESS_TEST_TIMEOUT_MS },
    async () => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [builtServerPath],
        env: testStdioEnvironment(),
        stderr: "pipe"
      })
      const client = new Client(
        { name: "spawned-released-client", version: "1.0.0" },
        { versionNegotiation: { mode: { pin: protocolVersion } } }
      )

      try {
        await client.connect(transport)
        const discovery = client.getDiscoverResult()
        const tools = await client.listTools()

        expect(discovery?.supportedVersions).toContain(protocolVersion)
        expect(tools.tools.map((tool) => tool.name)).toContain("get_huly_context")
      } finally {
        await transport.close()
      }
    }
  )

  it(
    "publishes the schema opt-in to fresh sessions and preserves exact lookup payloads over stdio",
    { timeout: SPAWNED_PROCESS_TEST_TIMEOUT_MS },
    async () => {
      for (const includeOutputSchema of [undefined, false, true]) {
        const transport = new StdioClientTransport({
          command: process.execPath,
          args: [builtServerPath],
          env: testStdioEnvironment(),
          stderr: "pipe"
        })
        const client = new Client(
          { name: "schema-fresh-session", version: "1.0.0" },
          { versionNegotiation: { mode: { pin: protocolVersion } } }
        )
        try {
          await client.connect(transport)
          const listed = await client.listTools()
          expect(listed.tools.find((tool) => tool.name === "get_tool_schema")?.inputSchema).toMatchObject({
            properties: { includeOutputSchema: { type: "boolean" } }
          })
          const response = await client.callTool({
            name: "get_tool_schema",
            arguments: {
              toolName: "create_relation",
              ...(includeOutputSchema === undefined ? {} : { includeOutputSchema })
            }
          })
          const parsed = Schema.decodeUnknownSync(Schema.Struct({ result: GetToolSchemaResultSchema }))(
            response.structuredContent
          ).result
          expect(parsed.inputSchema).toEqual(toolRegistry.tools.get("create_relation")?.inputSchema)
          expect(Object.hasOwn(parsed, "outputSchema")).toBe(includeOutputSchema === true)
          if (includeOutputSchema === true)
            expect(parsed.outputSchema).toEqual(toolRegistry.tools.get("create_relation")?.outputSchema)
          expect(response.content).toEqual([{ type: "text", text: JSON.stringify(parsed) }])
        } finally {
          await transport.close()
        }
      }
    }
  )

  it(
    "drains successful and invalid tool calls before the built command exits on EOF",
    { timeout: SPAWNED_PROCESS_TEST_TIMEOUT_MS },
    async () => {
      const child = spawn(process.execPath, [builtServerPath], {
        cwd: process.cwd(),
        env: testStdioEnvironment(),
        stdio: ["pipe", "pipe", "pipe"]
      })
      let stdout = ""
      let stderr = ""
      child.stdout.setEncoding("utf8")
      child.stderr.setEncoding("utf8")
      child.stdout.on("data", (chunk: string) => {
        stdout += chunk
      })
      child.stderr.on("data", (chunk: string) => {
        stderr += chunk
      })
      const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolveExit, reject) => {
        child.once("error", reject)
        child.once("close", (code, signal) => resolveExit({ code, signal }))
      })
      const request = (id: number, method: string, params: Record<string, unknown>) =>
        JSON.stringify({ jsonrpc: "2.0", id, method, params: { ...params, _meta: meta } })

      child.stdin.end(
        `${request(1, "server/discover", {})}\n${request(2, "tools/call", {
          name: "get_huly_context",
          arguments: {}
        })}\n${request(3, "tools/call", { name: "get_issue", arguments: {} })}\n`
      )

      const exit = await exited
      const responses = stdout
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => parseJsonRpcResponse(line))
      const byId = new Map(responses.map((response) => [response.id, response]))

      expect(exit).toEqual({ code: 0, signal: null })
      expect(byId.get(1)?.result).toBeDefined()
      expect(byId.get(2)?.result).toMatchObject({ structuredContent: { result: { transport: { type: "stdio" } } } })
      expect(byId.get(3)?.result).toMatchObject({ isError: true })
      expect(stderr).not.toContain("FiberFailure")
    }
  )

  it(
    "connects a released legacy client to the spawned built command",
    { timeout: SPAWNED_PROCESS_TEST_TIMEOUT_MS },
    async () => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [builtServerPath],
        env: testStdioEnvironment(),
        stderr: "pipe"
      })
      const client = new Client(
        { name: "codex-mcp-client", version: "1.0.0" },
        { versionNegotiation: { mode: "legacy" } }
      )

      try {
        await client.connect(transport)
        const tools = await client.listTools()

        expect(tools.tools.map((tool) => tool.name)).toContain("get_huly_context")
      } finally {
        await transport.close()
      }
    }
  )

  it(
    "serves Codex's exact 2025-06-18 handshake and tool discovery from the built command",
    { timeout: SPAWNED_PROCESS_TEST_TIMEOUT_MS },
    async () => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [builtServerPath],
        env: testStdioEnvironment(),
        stderr: "pipe"
      })
      try {
        await transport.start()

        const initialized = await sendAndReceive(transport, {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: legacyProtocolVersion,
            capabilities: {},
            clientInfo: { name: "codex", version: "1.0.0" }
          }
        })
        await transport.send({ jsonrpc: "2.0", method: "notifications/initialized" })
        const listed = await sendAndReceive(transport, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })

        expect(initialized.result).toMatchObject({ protocolVersion: legacyProtocolVersion })
        expect(initialized.error).toBeUndefined()
        expect(listed.result).toMatchObject({
          tools: expect.arrayContaining(
            ["get_huly_context", "search_tools", "get_tool_schema", "invoke_tool"].map((name) =>
              expect.objectContaining({ name })
            )
          )
        })
      } finally {
        await transport.close()
      }
    }
  )
})
