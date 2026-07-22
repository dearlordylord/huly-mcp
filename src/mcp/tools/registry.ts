import type { ParseResult } from "effect"
import { Cause, Chunk, Data, Effect, Either, Exit, Schema } from "effect"

import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js"

import type { ToolWarning } from "../../domain/schemas/tool-warnings.js"
import { HulyClient } from "../../huly/client.js"
import { Diagnostics, makeDiagnosticsScope } from "../../huly/diagnostics.js"
import { type HulyDomainError, HulyError } from "../../huly/errors.js"
import { HulyStorageClient } from "../../huly/storage.js"
import { WorkspaceClient, type WorkspaceClientOperations } from "../../huly/workspace-client.js"
import {
  createImageSuccessResponse,
  createInvalidParamsError,
  createSuccessResponse,
  formatParseError,
  mapDomainCauseToMcp,
  mapDomainErrorToMcp,
  mapParseCauseToMcp,
  type McpImageContent,
  type McpToolResponse
} from "../error-mapping.js"
import { createToolOutputSchema, type McpOutputSchema } from "../tool-output-schema.js"

export const ToolName = Schema.NonEmptyTrimmedString.pipe(Schema.brand("ToolName")).annotations({
  identifier: "ToolName",
  title: "ToolName",
  description: "Exact MCP tool name registered by this server."
})
export type ToolName = Schema.Schema.Type<typeof ToolName>

export const ToolDescription = Schema.NonEmptyTrimmedString.pipe(Schema.brand("ToolDescription")).annotations({
  identifier: "ToolDescription",
  title: "ToolDescription",
  description: "Human-readable MCP tool description."
})
export type ToolDescription = Schema.Schema.Type<typeof ToolDescription>

export const ToolCategory = Schema.NonEmptyTrimmedString.pipe(Schema.brand("ToolCategory")).annotations({
  identifier: "ToolCategory",
  title: "ToolCategory",
  description: "MCP tool category used for toolset filtering and proxy discovery."
})
export type ToolCategory = Schema.Schema.Type<typeof ToolCategory>

export const makeToolName = (value: string): ToolName => ToolName.make(value)
export const makeToolDescription = (value: string): ToolDescription => ToolDescription.make(value)
export const makeToolCategory = (value: string): ToolCategory => ToolCategory.make(value)

export const parseToolName = (input: unknown): ToolName | undefined => {
  const decoded = Schema.decodeUnknownEither(ToolName)(input)
  return Either.isRight(decoded) ? decoded.right : undefined
}

export interface ToolDefinition<Name extends string = string> {
  readonly name: Name
  readonly description: ToolDescription
  readonly inputSchema: object
  readonly outputSchema: McpOutputSchema
  readonly category: ToolCategory
  readonly annotations?: ToolAnnotations
}

// Raw static declaration input. createToolDefinition parses these literals into
// branded ToolDefinition metadata before any registry/listing/call path sees them.
interface ToolDefinitionSpec {
  readonly name: string
  readonly description: string
  readonly inputSchema: object
  readonly outputSchema: McpOutputSchema
  readonly category: string
  readonly annotations?: ToolAnnotations
}

export const createToolDefinition = (spec: ToolDefinitionSpec): ToolDefinition => ({
  name: spec.name,
  description: makeToolDescription(spec.description),
  inputSchema: spec.inputSchema,
  outputSchema: spec.outputSchema,
  category: makeToolCategory(spec.category),
  ...(spec.annotations === undefined ? {} : { annotations: spec.annotations })
})

const deriveTitle = (name: string): string =>
  name.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")

const READ_PREFIXES = ["list_", "get_", "describe_", "search_", "fulltext_", "download_", "preview_"]
const CREATE_PREFIXES = ["create_", "add_", "upload_", "send_", "log_"]
const UPDATE_PREFIXES = [
  "update_",
  "edit_",
  "set_",
  "approve_",
  "reject_",
  "cancel_",
  "pin_",
  "unpin_",
  "mark_",
  "archive_",
  "start_",
  "stop_",
  "save_",
  "unsave_",
  "remove_",
  "move_"
]
const DELETE_PREFIXES = ["delete_"]

const matchesPrefix = (name: string, prefixes: ReadonlyArray<string>): boolean =>
  prefixes.some((p) => name.startsWith(p))

const deriveAnnotations = (name: string): ToolAnnotations => {
  const title = deriveTitle(name)

  if (matchesPrefix(name, READ_PREFIXES)) {
    return { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
  if (matchesPrefix(name, CREATE_PREFIXES)) {
    return { title, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }
  if (matchesPrefix(name, UPDATE_PREFIXES)) {
    return { title, readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
  if (matchesPrefix(name, DELETE_PREFIXES)) {
    return { title, readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }
  return { title, readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
}

export const resolveAnnotations = (tool: ToolDefinition): ToolAnnotations => ({
  ...deriveAnnotations(tool.name),
  ...tool.annotations
})

export type RegisteredTool<Name extends string = string> = ToolDefinition<Name> & {
  readonly operation: RegisteredOperation<Name>
  readonly handler: (
    args: unknown,
    hulyClient: HulyClient["Type"],
    storageClient: HulyStorageClient["Type"],
    workspaceClient?: WorkspaceClientOperations
  ) => Promise<McpToolResponse>
}

export interface ToolOperationSuccess {
  readonly result: unknown
  readonly warnings: ReadonlyArray<ToolWarning>
  readonly image?: McpImageContent
}

class ToolParseFailure extends Data.TaggedError("ToolParseFailure")<{
  readonly cause: Cause.Cause<ParseResult.ParseError>
  readonly toolName: string
}> {}

class ToolDomainFailure extends Data.TaggedError("ToolDomainFailure")<{
  readonly cause: Cause.Cause<HulyDomainError>
  readonly warnings: ReadonlyArray<ToolWarning>
}> {}

class ToolProvisionFailure extends Data.TaggedError("ToolProvisionFailure")<{
  readonly error: HulyDomainError
}> {}

class ToolOutputFailure extends Data.TaggedError("ToolOutputFailure")<{
  readonly toolName: string
  readonly warnings: ReadonlyArray<ToolWarning>
}> {}

type ToolOperationFailure =
  | ToolDomainFailure
  | ToolOutputFailure
  | ToolParseFailure
  | ToolProvisionFailure

interface RegisteredOperation<Name extends string = string> extends ToolDefinition<Name> {
  readonly execute: (
    args: unknown,
    hulyClient: HulyClient["Type"],
    storageClient: HulyStorageClient["Type"],
    workspaceClient?: WorkspaceClientOperations
  ) => Effect.Effect<ToolOperationSuccess, ToolOperationFailure>
}

export const createMissingArgumentsError = (toolName: string): McpToolResponse =>
  createInvalidParamsError(
    `Invalid parameters for ${toolName}: missing arguments object. Pass an arguments object; use {} when you want defaults for optional parameters.`,
    "MissingArguments"
  )

export const createUnexpectedArgumentsError = (toolName: string): McpToolResponse =>
  createInvalidParamsError(
    `Invalid parameters for ${toolName}: this tool does not accept arguments. Pass {} or omit arguments.`,
    "UnexpectedArguments"
  )

export const isEmptyArgumentsObject = (args: unknown): boolean =>
  args === undefined
  || (typeof args === "object" && args !== null && !Array.isArray(args) && Object.keys(args).length === 0)

interface ToolInputSchema {
  readonly properties?: Record<string, unknown>
  readonly required?: ReadonlyArray<string>
  readonly anyOf?: ReadonlyArray<ToolInputSchemaVariant>
  readonly oneOf?: ReadonlyArray<ToolInputSchemaVariant>
  readonly additionalProperties?: unknown
}

interface ToolInputSchemaVariant {
  readonly properties?: Record<string, unknown>
  readonly required?: ReadonlyArray<string>
  readonly type?: unknown
}

const isToolInputSchema = (schema: object): schema is ToolInputSchema => typeof schema === "object"

const hasRequiredFields = (schema: ToolInputSchemaVariant): boolean => (schema.required?.length ?? 0) > 0

const hasDeclaredProperties = (schema: ToolInputSchemaVariant): boolean =>
  Object.keys(schema.properties ?? {}).length > 0

const unionVariants = (schema: ToolInputSchema): ReadonlyArray<ToolInputSchemaVariant> => [
  ...(schema.anyOf ?? []),
  ...(schema.oneOf ?? [])
]

const EMPTY_EFFECT_STRUCT_VARIANT_COUNT = 2

const isEmptySchemaVariant = (schema: ToolInputSchemaVariant): boolean =>
  !hasRequiredFields(schema) && !hasDeclaredProperties(schema)

/**
 * Effect encodes a no-argument tool's empty `Schema.Struct({})` as a two-variant
 * union — an empty `object` and an empty `array`, neither carrying properties or
 * required fields. We detect that exact shape so such tools count as no-argument
 * (callable with no input) instead of demanding an arguments object.
 *
 * This is coupled to Effect's JSON Schema output: if a future Effect version
 * changes how it encodes empty structs, the "classifies empty Effect Struct union
 * schemas" property in `test/mcp/registry.property.test.ts` fails loudly rather
 * than this silently misclassifying tools.
 */
const isEmptyStructUnionSchema = (schema: ToolInputSchema): boolean => {
  const variants = unionVariants(schema)
  const types = new Set(variants.map((variant) => variant.type))

  return variants.length === EMPTY_EFFECT_STRUCT_VARIANT_COUNT
    && isEmptySchemaVariant(schema)
    && variants.every(isEmptySchemaVariant)
    && types.has("object")
    && types.has("array")
}

export const requiresArgumentsObject = (tool: ToolDefinition): boolean =>
  isToolInputSchema(tool.inputSchema)
  && (
    hasRequiredFields(tool.inputSchema)
    || unionVariants(tool.inputSchema).some(hasRequiredFields)
  )

export const isNoArgumentTool = (tool: ToolDefinition): boolean =>
  isToolInputSchema(tool.inputSchema) && !requiresArgumentsObject(tool)
  && (
    (!hasDeclaredProperties(tool.inputSchema) && tool.inputSchema.additionalProperties === false)
    || isEmptyStructUnionSchema(tool.inputSchema)
  )

const encodeOutput = (schema: Schema.Schema.AnyNoContext, result: unknown): unknown =>
  Schema.encodeUnknownSync(schema)(result)

type ResultSchema = Schema.Schema.AnyNoContext

type SchemaResult<S extends ResultSchema> = Schema.Schema.Type<S>

// eslint-disable-next-line functional/no-mixed-types -- tool specs bundle static metadata with an optional per-tool image projection hook.
interface ToolSpec<Name extends string, S extends ResultSchema> {
  readonly name: Name
  readonly description: string
  readonly inputSchema: object
  readonly resultSchema: S
  readonly category: string
  readonly annotations?: ToolAnnotations
  /**
   * When set, the returned image is delivered to MCP clients as an image
   * content block and the result's `data` field is omitted from the
   * structured result so the payload travels only once.
   */
  readonly imageContent?: (result: SchemaResult<S>) => McpImageContent | undefined
}

const stripResultSchema = <Name extends string, S extends ResultSchema>(
  spec: ToolSpec<Name, S>
): ToolDefinition<Name> => ({
  name: spec.name,
  description: makeToolDescription(spec.description),
  inputSchema: spec.inputSchema,
  outputSchema: createToolOutputSchema(spec.resultSchema),
  category: makeToolCategory(spec.category),
  ...(spec.annotations === undefined ? {} : { annotations: spec.annotations })
})

interface HandlerArgs {
  readonly hulyClient: HulyClient["Type"]
  readonly storageClient: HulyStorageClient["Type"]
  readonly workspaceClient: WorkspaceClientOperations | undefined
}

type ProvideServices<R> = (
  args: HandlerArgs
) => <A, E, Remainder>(
  effect: Effect.Effect<A, E, R | Remainder>
) => Either.Either<Effect.Effect<A, E, Remainder>, HulyDomainError>

const provideHulyClient: ProvideServices<HulyClient> = (args) => (effect) =>
  Either.right(effect.pipe(Effect.provideService(HulyClient, args.hulyClient)))

const provideStorageClient: ProvideServices<HulyStorageClient> = (args) => (effect) =>
  Either.right(effect.pipe(Effect.provideService(HulyStorageClient, args.storageClient)))

const provideCombinedClient: ProvideServices<HulyClient | HulyStorageClient> = (args) => (effect) =>
  Either.right(
    effect.pipe(
      Effect.provideService(HulyClient, args.hulyClient),
      Effect.provideService(HulyStorageClient, args.storageClient)
    )
  )

const provideWorkspaceClient: ProvideServices<WorkspaceClient> = (args) => (effect) =>
  args.workspaceClient !== undefined
    ? Either.right(effect.pipe(Effect.provideService(WorkspaceClient, args.workspaceClient)))
    : Either.left(new HulyError({ message: "WorkspaceClient not available" }))

const omitKey = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([entryKey]) => entryKey !== key))
    : value

const createOperationExecutor = <P, Svc, R>(
  toolName: string,
  provide: ProvideServices<Svc>,
  parse: (input: unknown) => Effect.Effect<P, ParseResult.ParseError>,
  operation: (params: P) => Effect.Effect<R, HulyDomainError, Svc | Diagnostics>,
  encode: (result: R) => unknown,
  imageContent?: (result: R) => McpImageContent | undefined
): RegisteredOperation["execute"] =>
(args, hulyClient, storageClient, workspaceClient) =>
  Effect.gen(function*() {
    const parseResult = yield* Effect.exit(parse(args))

    if (Exit.isFailure(parseResult)) {
      return yield* new ToolParseFailure({ cause: parseResult.cause, toolName })
    }

    const diagnosticsScope = yield* makeDiagnosticsScope
    const provided = provide({
      hulyClient,
      storageClient,
      workspaceClient
    })(operation(parseResult.value))

    if (Either.isLeft(provided)) {
      return yield* new ToolProvisionFailure({ error: provided.left })
    }

    const operationResult = yield* Effect.exit(
      provided.right.pipe(Effect.provideService(Diagnostics, diagnosticsScope.service))
    )
    const warnings = yield* diagnosticsScope.drainWarnings

    if (Exit.isFailure(operationResult)) {
      return yield* new ToolDomainFailure({ cause: operationResult.cause, warnings })
    }

    const output = yield* Effect.try({
      try: () => encode(operationResult.value),
      catch: () => new ToolOutputFailure({ toolName, warnings })
    })

    const image = imageContent?.(operationResult.value)
    return image === undefined
      ? { result: output, warnings }
      // The base64 payload travels only in the image content block; drop the
      // result's `data` field so the structured result stays metadata-only.
      : { result: omitKey(output, "data"), warnings, image }
  })

const operationFailureToMcp = (failure: ToolOperationFailure): McpToolResponse => {
  switch (failure._tag) {
    case "ToolDomainFailure":
      return mapDomainCauseToMcp(failure.cause, failure.warnings)
    case "ToolOutputFailure":
      return mapDomainErrorToMcp(
        new HulyError({ message: `Tool ${failure.toolName} produced invalid output` }),
        failure.warnings
      )
    case "ToolParseFailure":
      return mapParseCauseToMcp(failure.cause, failure.toolName)
    case "ToolProvisionFailure":
      return mapDomainErrorToMcp(failure.error)
  }
}

const operationSuccessToMcp = (success: ToolOperationSuccess): McpToolResponse =>
  success.image === undefined
    ? createSuccessResponse(success.result, success.warnings)
    : createImageSuccessResponse(success.result, success.image, success.warnings)

const firstFailureMessage = <E extends { readonly message: string }>(
  cause: Cause.Cause<E>
): string | undefined => {
  if (Cause.isFailType(cause)) return cause.error.message
  const firstFailure = Chunk.toArray(Cause.failures(cause))[0]
  return firstFailure?.message
}

export const formatOperationFailure = (failure: ToolOperationFailure): string => {
  switch (failure._tag) {
    case "ToolDomainFailure":
      return firstFailureMessage(failure.cause) ?? "An unexpected error occurred"
    case "ToolOutputFailure":
      return `Tool ${failure.toolName} produced invalid output`
    case "ToolParseFailure": {
      if (Cause.isFailType(failure.cause)) {
        return `Invalid parameters for ${failure.toolName}: ${formatParseError(failure.cause.error)}`
      }
      const firstFailure = Chunk.toArray(Cause.failures(failure.cause))[0]
      return firstFailure === undefined
        ? "An unexpected error occurred"
        : `Invalid parameters for ${failure.toolName}: ${formatParseError(firstFailure)}`
    }
    case "ToolProvisionFailure":
      return failure.error.message
  }
}

const createHandler =
  (operation: RegisteredOperation): RegisteredTool["handler"] =>
  async (args, hulyClient, storageClient, workspaceClient) => {
    return await Effect.runPromise(
      operation.execute(args, hulyClient, storageClient, workspaceClient).pipe(
        Effect.match({
          onFailure: operationFailureToMcp,
          onSuccess: operationSuccessToMcp
        })
      )
    )
  }

const defineProvidedTool = <const Name extends string, P, Svc, S extends ResultSchema>(
  spec: ToolSpec<Name, S>,
  provide: ProvideServices<Svc>,
  parse: (input: unknown) => Effect.Effect<P, ParseResult.ParseError>,
  operation: (params: P) => Effect.Effect<SchemaResult<S>, HulyDomainError, Svc | Diagnostics>
): RegisteredTool<Name> => {
  const definition = stripResultSchema(spec)
  const registeredOperation: RegisteredOperation<Name> = {
    ...definition,
    execute: createOperationExecutor(
      spec.name,
      provide,
      parse,
      operation,
      (result) => encodeOutput(spec.resultSchema, result),
      spec.imageContent
    )
  }

  return {
    ...definition,
    operation: registeredOperation,
    handler: createHandler(registeredOperation)
  }
}

export const defineTool = <const Name extends string, P, S extends ResultSchema>(
  spec: ToolSpec<Name, S>,
  parse: (input: unknown) => Effect.Effect<P, ParseResult.ParseError>,
  operation: (params: P) => Effect.Effect<SchemaResult<S>, HulyDomainError, HulyClient | Diagnostics>
): RegisteredTool<Name> => defineProvidedTool(spec, provideHulyClient, parse, operation)

export const defineStorageTool = <const Name extends string, P, S extends ResultSchema>(
  spec: ToolSpec<Name, S>,
  parse: (input: unknown) => Effect.Effect<P, ParseResult.ParseError>,
  operation: (params: P) => Effect.Effect<SchemaResult<S>, HulyDomainError, HulyStorageClient | Diagnostics>
): RegisteredTool<Name> => defineProvidedTool(spec, provideStorageClient, parse, operation)

export const defineCombinedTool = <const Name extends string, P, S extends ResultSchema>(
  spec: ToolSpec<Name, S>,
  parse: (input: unknown) => Effect.Effect<P, ParseResult.ParseError>,
  operation: (
    params: P
  ) => Effect.Effect<SchemaResult<S>, HulyDomainError, HulyClient | HulyStorageClient | Diagnostics>
): RegisteredTool<Name> => defineProvidedTool(spec, provideCombinedClient, parse, operation)

export const defineWorkspaceTool = <const Name extends string, P, S extends ResultSchema>(
  spec: ToolSpec<Name, S>,
  parse: (input: unknown) => Effect.Effect<P, ParseResult.ParseError>,
  operation: (params: P) => Effect.Effect<SchemaResult<S>, HulyDomainError, WorkspaceClient | Diagnostics>
): RegisteredTool<Name> => defineProvidedTool(spec, provideWorkspaceClient, parse, operation)

export const defineNoParamsWorkspaceTool = <const Name extends string, S extends ResultSchema>(
  spec: Omit<ToolSpec<Name, S>, "inputSchema"> & { readonly inputSchema: object },
  operation: () => Effect.Effect<SchemaResult<S>, HulyDomainError, WorkspaceClient | Diagnostics>
): RegisteredTool<Name> =>
  defineProvidedTool(
    spec,
    provideWorkspaceClient,
    () => Effect.succeed(undefined),
    operation
  )
