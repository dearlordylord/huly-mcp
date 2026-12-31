import { createHash } from "node:crypto"
import assert from "node:assert/strict"
import { Schema } from "effect"
import * as McpSchema from "effect/ai/McpSchema"
import * as RpcSerialization from "effect/rpc/RpcSerialization"
import { Tiktoken } from "js-tiktoken/lite"
import ranks from "js-tiktoken/ranks/o200k_base"

export const hash = (value) => createHash("sha256").update(value).digest("hex")
export const tokenizerProvenance = {
  package: "js-tiktoken",
  version: "1.0.21",
  encoding: "o200k_base",
  dataSha256: hash(JSON.stringify(ranks))
}
export const makeMeasure = () => {
  const tokenizer = new Tiktoken(ranks)
  const size = (value) => {
    const json = JSON.stringify(Schema.decodeUnknownSync(Schema.Json)(value))
    return { utf8Bytes: Buffer.byteLength(json, "utf8"), tokens: tokenizer.encode(json).length }
  }
  const codec = RpcSerialization.ndJsonRpc({ controlMessages: false }).makeUnsafe()
  const wire = (method, params, result) => {
    const request = codec.encode({ _tag: "Request", id: "benchmark-1", tag: method, payload: params, headers: [] })
    const response = codec.encode({ _tag: "Exit", requestId: "benchmark-1", exit: { _tag: "Success", value: result } })
    assert.equal(typeof request, "string")
    assert.equal(typeof response, "string")
    Schema.decodeUnknownSync(McpSchema.JsonRpcRequest)(JSON.parse(request))
    Schema.decodeUnknownSync(McpSchema.JsonRpcResponse)(JSON.parse(response))
    assert.ok(request.endsWith("\n") && response.endsWith("\n"))
    return {
      framing: "Effect RpcSerialization.ndJsonRpc, fixed string id benchmark-1, UTF-8 with LF",
      requestUtf8Bytes: Buffer.byteLength(request, "utf8"),
      responseUtf8Bytes: Buffer.byteLength(response, "utf8"),
      requestSha256: hash(request),
      responseSha256: hash(response)
    }
  }
  return { size, wire }
}

export const median = (values) => {
  assert.ok(values.length > 0)
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export const assertEqual = (actual, expected, label) => assert.deepEqual(actual, expected, label)
export const assertSuccess = (response, label, warningCodes = []) => {
  assert.notEqual(response.isError, true, `${label}: unexpected error ${JSON.stringify(response)}`)
  assert.ok(response.structuredContent, `${label}: missing structured output`)
  assertEqual(
    (response.structuredContent.warnings ?? []).map((warning) => warning.code),
    warningCodes,
    `${label}: warnings`
  )
  assert.ok(
    response.content.some(
      (block) => block.type === "text" && block.text === JSON.stringify(response.structuredContent.result)
    ),
    `${label}: text/structured mismatch`
  )
  return response.structuredContent.result
}
