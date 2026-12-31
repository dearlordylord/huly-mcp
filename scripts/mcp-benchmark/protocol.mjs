import { GetIssueContextResultSchema } from "../../src/domain/schemas/issue-context.js"
import { ListIssuesResultSchema } from "../../src/domain/schemas/issues-results.js"
import assert from "node:assert/strict"
import { Schema } from "effect"
import * as McpSchema from "effect/ai/McpSchema"
import { IssueSchema } from "../../src/domain/schemas/issues.js"
import { ListCommentsResultSchema } from "../../src/domain/schemas/comments.js"
import { ListIssueRelationsResultSchema } from "../../src/domain/schemas/relations.js"
import { ToolWarningSchema } from "../../src/domain/schemas/tool-warnings.js"
import { GetToolSchemaResultSchema, SearchToolsResultSchema } from "../../src/mcp/proxy-tools.js"

const Warnings = Schema.optionalKey(Schema.Array(ToolWarningSchema))
const resultSchemas = {
  search_tools: SearchToolsResultSchema,
  get_tool_schema: GetToolSchemaResultSchema,
  list_issues: ListIssuesResultSchema,
  get_issue: IssueSchema,
  get_issue_context: GetIssueContextResultSchema,
  list_comments: ListCommentsResultSchema,
  list_issue_relations: ListIssueRelationsResultSchema
}
const toolResultSchema = (name, args) => {
  if (name === "invoke_tool")
    return Schema.Struct({
      toolName: Schema.Literal(args.toolName),
      result: toolResultSchema(args.toolName, args.arguments),
      warnings: Warnings
    })
  const schema = resultSchemas[name]
  assert.ok(schema, `missing benchmark payload contract for ${name}`)
  return schema
}

export const parseOperationSuccess = (name, args, value) => {
  const codec = Schema.fromJsonString(Schema.Struct({
    result: toolResultSchema(name, args),
    warnings: Schema.Array(ToolWarningSchema)
  }))
  return Schema.decodeUnknownSync(codec)(Schema.encodeUnknownSync(codec)(value, { onExcessProperty: "error" }), { onExcessProperty: "error" })
}

export const parseEnvelope = (text, method) => {
  const envelope = Schema.decodeUnknownSync(Schema.fromJsonString(McpSchema.JsonRpcResponse))(text)
  assert.ok("result" in envelope, `unexpected JSON-RPC error for ${method}`)
  assert.equal(envelope.id, "benchmark-1")
  const raw = Schema.decodeUnknownSync(Schema.Json)(envelope.result)
  const parsed = Schema.decodeUnknownSync(
    method === "tools/list" ? McpSchema.ListToolsResult : McpSchema.CallToolResult
  )(raw)
  return { parsed, raw }
}

export const parseToolResponse = (response, name, args) => {
  if (response.isError === true) {
    assert.equal(response.structuredContent, undefined, `${name}: error with structured success payload`)
    return response
  }
  const structuredContent = Schema.decodeUnknownSync(
    Schema.Struct({ result: toolResultSchema(name, args), warnings: Warnings })
  )(response.structuredContent)
  return { ...response, structuredContent }
}

export const parseMeasuredToolResponse = (raw) =>
  Schema.decodeUnknownSync(
    Schema.Struct({
      content: Schema.Array(Schema.Json),
      structuredContent: Schema.optionalKey(Schema.Struct({ result: Schema.Json, warnings: Warnings }))
    })
  )(raw)

export const parseMeasuredDefinitions = (raw) =>
  Schema.decodeUnknownSync(
    Schema.Struct({
      tools: Schema.Array(
        Schema.Struct({
          name: McpSchema.Tool.fields.name,
          description: McpSchema.Tool.fields.description,
          inputSchema: Schema.Json
        })
      )
    })
  )(raw).tools
