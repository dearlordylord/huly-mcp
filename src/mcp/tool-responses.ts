/**
 * MCP tool response types and builders.
 *
 * Split from error-mapping so response construction (success, image, warning
 * and wire conversion) lives apart from domain error classification.
 * error-mapping re-exports the public pieces for existing import sites.
 *
 * @module
 */
import type { ToolWarning } from "../domain/schemas/tool-warnings.js"

/**
 * MCP standard error codes.
 *
 * Single source of truth for MCP JSON-RPC error codes shared across modules — e.g.
 * resources.ts produces ResourceNotFound and the 2026 HTTP dispatcher remaps it.
 */
export const McpErrorCode = {
  InvalidParams: -32602,
  InternalError: -32603,
  ResourceNotFound: -32002
} as const

export type McpErrorCode = (typeof McpErrorCode)[keyof typeof McpErrorCode]

/**
 * Internal metadata for error tracking (stripped before sending to MCP).
 */
interface ErrorMetadata {
  errorCode: McpErrorCode
  errorTag?: string | undefined
}

/**
 * MCP protocol tool response structure.
 * Compatible with MCP SDK CallToolResult.
 * _meta carries internal error metadata, stripped by toMcpResponse before wire.
 */
type McpTextContent = { readonly type: "text"; readonly text: string }
export type McpImageContent = { readonly type: "image"; readonly data: string; readonly mimeType: string }
type McpTextContentList = [McpTextContent, ...Array<McpTextContent>]

interface McpToolResponseBase {
  readonly content: McpTextContentList
  readonly _meta?: ErrorMetadata
}

interface McpToolSuccessResponse extends McpToolResponseBase {
  structuredContent?: {
    readonly result: unknown
    readonly warnings?: ReadonlyArray<ToolWarning>
  }
  /** Delivered as an MCP image content block at the wire boundary (toMcpResponse). */
  readonly imageContent?: McpImageContent
  readonly isError?: false
}

interface McpToolErrorResponse extends McpToolResponseBase {
  readonly structuredContent?: never
  readonly isError: true
}

export type McpToolResponse = McpToolSuccessResponse | McpToolErrorResponse

type McpWireContentList = [McpTextContent, ...Array<McpTextContent | McpImageContent>]

// Type aliases (not interfaces) so they satisfy the MCP SDK's index-signature
// result types structurally.
type McpWireSuccessResponse = {
  readonly content: McpWireContentList
  readonly structuredContent?: {
    readonly result: unknown
    readonly warnings?: ReadonlyArray<ToolWarning>
  }
  readonly isError?: false
}

type McpWireErrorResponse = {
  readonly content: McpTextContentList
  readonly isError: true
}

type McpWireResponse = McpWireSuccessResponse | McpWireErrorResponse

/**
 * Error response with required metadata for error tracking/testing.
 */
export interface McpErrorResponseWithMeta extends McpToolErrorResponse {
  isError: true
  _meta: ErrorMetadata
}

const encodeJsonText = (value: unknown): string => {
  const text = JSON.stringify(value)
  return typeof text === "string" ? text : "null"
}

export const createErrorResponse = (
  text: string,
  errorCode: McpErrorCode,
  errorTag?: string,
  warnings: ReadonlyArray<ToolWarning> = []
): McpErrorResponseWithMeta => {
  const warningContent = warnings.length > 0
    ? [{ type: "text" as const, text: encodeJsonText({ warnings }) }]
    : []
  return {
    content: [{ type: "text" as const, text }, ...warningContent],
    isError: true,
    _meta: { errorCode, errorTag }
  }
}

export const createSuccessResponse = <T>(
  result: T,
  warnings: ReadonlyArray<ToolWarning> = []
): McpToolResponse => ({
  content: [
    { type: "text" as const, text: encodeJsonText(result) },
    ...(warnings.length > 0 ? [{ type: "text" as const, text: encodeJsonText({ warnings }) }] : [])
  ],
  structuredContent: warnings.length > 0
    ? {
      result,
      warnings
    }
    : {
      result
    }
})

/**
 * Success response that also delivers binary image content as an MCP image
 * content block. The structured result should carry only metadata; the image
 * bytes travel exclusively in the image block to avoid double payload.
 */
export const createImageSuccessResponse = <T>(
  result: T,
  image: McpImageContent,
  warnings: ReadonlyArray<ToolWarning> = []
): McpToolResponse => ({
  content: [
    { type: "text" as const, text: encodeJsonText(result) },
    ...(warnings.length > 0 ? [{ type: "text" as const, text: encodeJsonText({ warnings }) }] : [])
  ],
  imageContent: image,
  structuredContent: warnings.length > 0
    ? { result, warnings }
    : { result }
})

const appendWarningContent = (
  content: McpTextContentList,
  warnings: ReadonlyArray<ToolWarning>,
  replaceExistingWarningBlock: boolean
): McpTextContentList => {
  const [first, ...remaining] = content
  const preserved = replaceExistingWarningBlock ? remaining.slice(0, remaining.length - 1) : remaining
  return [first, ...preserved, { type: "text", text: encodeJsonText({ warnings }) }]
}

export const appendToolWarnings = (
  response: McpToolResponse,
  warnings: ReadonlyArray<ToolWarning>
): McpToolResponse => {
  if (warnings.length === 0) return response
  if (response.isError === true) {
    return {
      ...response,
      content: appendWarningContent(response.content, warnings, false)
    }
  }
  if (response.structuredContent === undefined) {
    return {
      ...response,
      content: appendWarningContent(response.content, warnings, false)
    }
  }
  const existingWarnings = response.structuredContent.warnings ?? []
  const combinedWarnings = [...existingWarnings, ...warnings]
  return {
    ...response,
    content: appendWarningContent(response.content, combinedWarnings, existingWarnings.length > 0),
    structuredContent: {
      result: response.structuredContent.result,
      warnings: combinedWarnings
    }
  }
}

export const createUnknownToolError = (toolName: string): McpErrorResponseWithMeta =>
  createErrorResponse(`Unknown tool: ${toolName}`, McpErrorCode.InvalidParams, "UnknownTool")

export const createInvalidParamsError = (message: string, errorTag?: string): McpErrorResponseWithMeta =>
  createErrorResponse(message, McpErrorCode.InvalidParams, errorTag)

export const toMcpResponse = (response: McpToolResponse): McpWireResponse =>
  response.isError === true
    ? {
      content: response.content,
      isError: true
    }
    : {
      content: response.imageContent === undefined
        ? response.content
        : [...response.content, response.imageContent],
      ...(response.structuredContent === undefined ? {} : { structuredContent: response.structuredContent }),
      ...(response.isError === undefined ? {} : { isError: response.isError })
    }
