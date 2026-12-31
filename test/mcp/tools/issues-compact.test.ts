import { Ajv } from "ajv"
import { describe, it } from "@effect/vitest"
import { Effect, Layer, Result, Schema } from "effect"
import { expect } from "vitest"

import {
  IssueCompactArraySchema,
  IssueSummaryArraySchema,
  ListIssuesResultSchema
} from "../../../src/domain/schemas/issues-results.js"
import { HulyClient } from "../../../src/huly/client.js"
import { HulyStorageClient } from "../../../src/huly/storage.js"
import { issueTools } from "../../../src/mcp/tools/issues.js"
import { defineTool } from "../../../src/mcp/tools/registry.js"
import { assertExists } from "../../../src/utils/assertions.js"

const compact = { issueId: "stable-id", identifier: "MOVED-2", title: "", status: "Open" }
const summary = { ...compact, labels: [], creator: { id: "person-1", name: "Person" }, modifiedOn: 123 }

describe("compact list result codec", () => {
  it("retains summary metadata and accepts both empty array variants", () => {
    const encode = Schema.encodeUnknownSync(ListIssuesResultSchema)
    expect(encode([summary])).toEqual([summary])
    expect(encode([compact])).toEqual([compact])
    expect(encode([])).toEqual([])
    expect(Schema.decodeUnknownSync(IssueSummaryArraySchema)([])).toEqual([])
    expect(Schema.decodeUnknownSync(IssueCompactArraySchema)([])).toEqual([])
  })

  it("rejects mixed arrays and excess compact keys instead of silently stripping them", () => {
    const parse = Schema.decodeUnknownResult(ListIssuesResultSchema)
    expect(Result.isFailure(parse([summary, compact]))).toBe(true)
    expect(Result.isFailure(parse([{ ...compact, description: "must not disappear" }]))).toBe(true)
    expect(Result.isFailure(Schema.encodeUnknownResult(ListIssuesResultSchema)([summary, compact]))).toBe(true)
  })

  it.effect("preserves both views through the actual registry second encoding", () =>
    Effect.gen(function* () {
      const client = yield* HulyClient
      const storage = yield* HulyStorageClient
      for (const { codec, rows } of [
        { rows: [summary], codec: IssueSummaryArraySchema },
        { rows: [compact], codec: IssueCompactArraySchema },
        { rows: [], codec: IssueSummaryArraySchema },
        { rows: [], codec: IssueCompactArraySchema }
      ]) {
        const firstEncoding = Schema.encodeUnknownSync(codec)(rows)
        const result = yield* Schema.decodeUnknownEffect(ListIssuesResultSchema)(firstEncoding)
        const tool = defineTool(
          {
            name: "compact_test",
            category: "issues",
            description: "Test compact encoding",
            inputSchema: {},
            resultSchema: ListIssuesResultSchema
          },
          Schema.decodeUnknownEffect(Schema.Struct({})),
          () => Effect.succeed(result)
        )
        const encoded = yield* tool.operation.execute({}, client, storage)
        expect(encoded.result).toEqual(rows)
      }
    }).pipe(Effect.provide(Layer.merge(HulyClient.testLayer({}), HulyStorageClient.testLayer({}))))
  )

  it("emits anyOf homogeneous arrays and strict compact object keys", () => {
    const tool = assertExists(issueTools.find((entry) => entry.name === "list_issues"))
    expect(tool.outputSchema.properties?.result).toMatchObject({ anyOf: [{ type: "array" }, { type: "array" }] })
    const validate = new Ajv({ strict: false }).compile(tool.outputSchema)
    for (const rows of [[], [summary], [compact]]) expect(validate({ result: rows })).toBe(true)
    expect(validate({ result: [summary, compact] })).toBe(false)
    expect(validate({ result: [{ ...compact, description: "excess" }] })).toBe(false)
    const schema = JSON.stringify(tool.outputSchema)
    expect(schema).toContain('"anyOf"')
    expect(schema).not.toContain('"oneOf"')
    expect(schema).toContain('"additionalProperties":false')
    expect(schema).toContain('"labels"')
    expect(JSON.stringify(tool.inputSchema)).toContain('"view"')
  })
})
