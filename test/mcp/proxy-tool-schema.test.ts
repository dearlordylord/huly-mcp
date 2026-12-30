import { Ajv } from "ajv"
import { Context, Effect, Exit, Layer, Schema } from "effect"
import { describe, expect, it } from "vitest"

import { HulyClient } from "../../src/huly/client.js"
import { HulyStorageClient } from "../../src/huly/storage.js"
import { dispatchEffectMcpTool } from "../../src/mcp/effect-ai-dispatch.js"
import { toClientCompatibleInputSchema } from "../../src/mcp/input-schema-compat.js"
import { resolveProtocolExposure } from "../../src/mcp/protocol-tool-exposure.js"
import { GetToolSchemaResultSchema, proxyToolDefinitions, SearchToolsResultSchema } from "../../src/mcp/proxy-tools.js"
import { parseMcpClientInfo } from "../../src/mcp/tool-mode.js"
import { createScopedRegistry, resolveAnnotations, toolRegistry } from "../../src/mcp/tools/index.js"
import { makeToolName, type ToolCategory, type ToolDefinition } from "../../src/mcp/tools/registry.js"

const definitionNamed = (name: string): ToolDefinition => {
  const tool = [...proxyToolDefinitions, ...toolRegistry.definitions].find((tool) => tool.name === name)
  if (tool === undefined) throw new Error(`Missing definition ${name}`)
  return tool
}

const scoped = createScopedRegistry({
  filteringActive: true,
  categories: new Set<ToolCategory>(),
  toolNames: new Set([makeToolName("list_projects")])
})
const exposure = (strict = false, pinned = false) =>
  resolveProtocolExposure(
    { fullRegistry: toolRegistry, scopedNativeRegistry: scoped },
    {
      exposureConfig: { configuredMode: "proxy", proxyOutputStrict: strict },
      toolScopeFilteringActive: strict || pinned,
      currentClientInfo: () => parseMcpClientInfo({ name: "codex", version: "schema-test" })
    }
  )

const dispatch = (name: string, args: unknown, strict = false, pinned = false) =>
  Effect.runPromise(
    dispatchEffectMcpTool(
      { getHulyContext: () => Effect.die("Schema lookup must not request Huly context") },
      exposure(strict, pinned),
      definitionNamed(name),
      args,
      async () => "offline",
      async () => {
        const services = await Effect.runPromise(
          Layer.build(Layer.merge(HulyClient.testLayer({}), HulyStorageClient.testLayer({}))).pipe(Effect.scoped)
        )
        return Exit.succeed({
          hulyClient: Context.get(services, HulyClient),
          storageClient: Context.get(services, HulyStorageClient)
        })
      }
    )
  )

const lookupResult = (response: Awaited<ReturnType<typeof dispatch>>) => {
  expect(response.isError).not.toBe(true)
  const result = Schema.decodeUnknownSync(GetToolSchemaResultSchema)(response.structuredContent?.result)
  expect(response.content).toEqual([{ type: "text", text: JSON.stringify(result) }])
  const validate = new Ajv({ strict: false }).compile(definitionNamed("get_tool_schema").outputSchema)
  expect(validate(response.structuredContent), JSON.stringify(validate.errors)).toBe(true)
  return result
}

describe("input-focused proxy schema lookup", () => {
  it.each(["list_projects", "edit_document", "create_relation"])(
    "preserves the complete registered %s input, metadata and optional output in both representations",
    async (toolName) => {
      const tool = toolRegistry.tools.get(toolName)
      if (tool === undefined) throw new Error(`Missing registered tool ${toolName}`)
      const registeredBefore = structuredClone({ inputSchema: tool.inputSchema, outputSchema: tool.outputSchema })
      const expected = {
        name: tool.name,
        category: tool.category,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: resolveAnnotations(tool)
      }
      for (const args of [{ toolName }, { toolName, includeOutputSchema: false }]) {
        const result = lookupResult(await dispatch("get_tool_schema", args))
        expect(result).toEqual(expected)
        expect(Object.hasOwn(result, "outputSchema")).toBe(false)
      }
      expect(lookupResult(await dispatch("get_tool_schema", { toolName, includeOutputSchema: true }))).toEqual({
        ...expected,
        outputSchema: tool.outputSchema
      })
      expect({ inputSchema: tool.inputSchema, outputSchema: tool.outputSchema }).toEqual(registeredBefore)
    }
  )

  it("retains references, discriminated union branches and edit requirements lost by native listing", async () => {
    const relation = lookupResult(await dispatch("get_tool_schema", { toolName: "create_relation" }))
    const edit = lookupResult(await dispatch("get_tool_schema", { toolName: "edit_document" }))
    const relationSchema = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json))(relation.inputSchema)
    const editSchema = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json))(edit.inputSchema)
    expect(relationSchema.$defs).toBeDefined()
    expect(relationSchema.properties).toMatchObject({
      source: {
        anyOf: expect.arrayContaining([expect.objectContaining({ required: ["kind", "funnel", "identifier"] })])
      }
    })
    expect(editSchema).toHaveProperty("$ref")
    expect(editSchema).toHaveProperty("allOf")
    expect(editSchema.anyOf).toContainEqual({ required: ["old_text", "new_text"] })
    expect(edit.inputSchema).not.toEqual(toClientCompatibleInputSchema(definitionNamed("edit_document").inputSchema))
    const validate = new Ajv({ strict: false }).compile(relationSchema)
    expect(
      validate({ association: "Related", source: { kind: "lead", funnel: "Sales" }, target: { kind: "raw", id: "x" } })
    ).toBe(false)
    expect(
      validate({
        association: "Related",
        source: { kind: "lead", funnel: "Sales", identifier: "LEAD-1" },
        target: { kind: "raw", id: "x" }
      })
    ).toBe(true)
  })

  it.each(["true", "false", 0, 1, null, [], {}])(
    "rejects invalid includeOutputSchema %j at the typed boundary",
    async (flag) => {
      const response = await dispatch("get_tool_schema", { toolName: "list_projects", includeOutputSchema: flag })
      expect(response).toMatchObject({ isError: true, _meta: { errorCode: -32602, errorTag: "ParseError" } })
      expect(response.structuredContent).toBeUndefined()
    }
  )

  it("publishes the Boolean opt-in and an optional outputSchema in the result contract", () => {
    const tool = definitionNamed("get_tool_schema")
    const validate = new Ajv({ strict: false }).compile(tool.inputSchema)
    expect(validate({ toolName: "list_projects" })).toBe(true)
    expect(validate({ toolName: "list_projects", includeOutputSchema: false })).toBe(true)
    expect(validate({ toolName: "list_projects", includeOutputSchema: true })).toBe(true)
    expect(validate({ toolName: "list_projects", includeOutputSchema: "true" })).toBe(false)
    expect(tool.inputSchema).toMatchObject({
      properties: { includeOutputSchema: { type: "boolean" } },
      required: ["toolName"]
    })
    expect(tool.outputSchema).toMatchObject({
      properties: { result: { required: ["name", "category", "description", "inputSchema", "annotations"] } }
    })
  })

  it("enforces missing and strict scope targets while retaining pinned proxy lookup", async () => {
    for (const includeOutputSchema of [false, true]) {
      expect(await dispatch("get_tool_schema", { toolName: "missing_tool", includeOutputSchema })).toMatchObject({
        isError: true
      })
      expect(
        await dispatch("get_tool_schema", { toolName: "list_teamspaces", includeOutputSchema }, true)
      ).toMatchObject({ isError: true })
      expect(
        lookupResult(await dispatch("get_tool_schema", { toolName: "list_projects", includeOutputSchema }, true)).name
      ).toBe("list_projects")
      expect(
        lookupResult(
          await dispatch("get_tool_schema", { toolName: "list_teamspaces", includeOutputSchema }, false, true)
        ).name
      ).toBe("list_teamspaces")
      expect(
        lookupResult(await dispatch("get_tool_schema", { toolName: "list_projects", includeOutputSchema }, false, true))
          .name
      ).toBe("list_projects")
    }
  })

  it("supports search, input lookup and invocation plus known-argument direct invocation", async () => {
    const search = await dispatch("search_tools", { query: "list_projects", limit: 1 })
    const matches = Schema.decodeUnknownSync(SearchToolsResultSchema)(search.structuredContent?.result).matches
    expect(matches[0]?.name).toBe("list_projects")
    const lookup = lookupResult(await dispatch("get_tool_schema", { toolName: matches[0]?.name }))
    const invoked = await dispatch("invoke_tool", { toolName: lookup.name, arguments: {} })
    const direct = await dispatch("list_projects", {})
    expect(invoked.isError).not.toBe(true)
    expect(direct.isError).not.toBe(true)
    expect(invoked.structuredContent?.result).toEqual({
      toolName: lookup.name,
      result: direct.structuredContent?.result
    })
  })
})
