import { Client } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { Redacted, Schema } from "effect"
import { resolve } from "node:path"
import { GetIssueContextParamsSchema, GetIssueContextResultSchema } from "../src/domain/schemas/issue-context.js"
import { ToolWarningSchema } from "../src/domain/schemas/tool-warnings.js"

const Arguments = Schema.Struct({ mode: Schema.Literals(["native", "proxy"]), parameters: GetIssueContextParamsSchema })
const Warnings = Schema.optionalKey(Schema.Array(ToolWarningSchema))
const Structured = Schema.Struct({ result: GetIssueContextResultSchema, warnings: Warnings })
const Deferred = Schema.Struct({
  result: Schema.Struct({
    toolName: Schema.Literal("get_issue_context"),
    result: GetIssueContextResultSchema,
    warnings: Warnings
  }),
  warnings: Warnings
})
const Reply = Schema.Struct({
  content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
  structuredContent: Schema.Unknown,
  isError: Schema.optionalKey(Schema.Boolean)
})
const Environment = Schema.Record(Schema.String, Schema.RedactedFromValue(Schema.String))
const main = async () => {
  const args = Schema.decodeUnknownSync(Schema.fromJsonString(Arguments))(process.argv[2])
  const environment = Schema.decodeUnknownSync(Environment)(
    Object.fromEntries(Object.entries(process.env).filter((entry) => entry[1] !== undefined))
  )
  const client = new Client({
    name: args.mode === "proxy" ? "codex-cli" : "claude-code",
    version: "context-certification"
  })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve("dist/index.cjs")],
    stderr: "pipe",
    env: {
      ...Object.fromEntries(Object.entries(environment).map(([key, value]) => [key, Redacted.value(value)])),
      HULY_TOOL_MODE: args.mode,
      LAZY_ENVS: "true",
      HULY_MCP_TELEMETRY: "0"
    }
  })
  try {
    await client.connect(transport, { timeout: 10_000, maxTotalTimeout: 10_000 })
    const raw: unknown = await client.callTool(
      {
        name: args.mode === "native" ? "get_issue_context" : "invoke_tool",
        arguments:
          args.mode === "native" ? args.parameters : { toolName: "get_issue_context", arguments: args.parameters }
      },
      { timeout: 45_000, maxTotalTimeout: 45_000 }
    )
    const reply = Schema.decodeUnknownSync(Reply)(raw)
    if (reply.isError === true) throw new Error("Context read failed")
    const structured =
      args.mode === "native"
        ? Schema.decodeUnknownSync(Structured)(reply.structuredContent)
        : Schema.decodeUnknownSync(Deferred)(reply.structuredContent).result
    const text = reply.content[0]?.text
    const textResult =
      args.mode === "native"
        ? Schema.decodeUnknownSync(Schema.fromJsonString(GetIssueContextResultSchema))(text)
        : Schema.decodeUnknownSync(Schema.fromJsonString(Deferred.fields.result))(text).result
    if (JSON.stringify(textResult) !== JSON.stringify(structured.result))
      throw new Error("Context structured/text mismatch")
    process.stdout.write(JSON.stringify(structured) + "\n")
  } finally {
    await transport.close()
    await client.close()
  }
}
void main().catch(() => {
  process.stderr.write("Context protocol certification failed; no mutation retried.\n")
  process.exitCode = 1
})
