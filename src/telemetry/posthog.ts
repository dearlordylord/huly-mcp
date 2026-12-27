import { PostHog } from "posthog-node"
import { Schema } from "effect"

import { writeStderrLine } from "../utils/stderr.js"
import { VERSION } from "../version.js"
import { mcpTelemetryContext, type TelemetryRuntimeContext } from "./context.js"
import {
  AttachmentIdSchema,
  ResidentAttachmentEventSchema,
  ResidentFailureEventSchema,
  ToolStatusSchema
} from "./events.js"
import type { TelemetryOperations, ToolCalledProps } from "./telemetry.js"

const POSTHOG_API_KEY = "phc_TGfFqCGdnF0p68wuFzd5WSw1IsBvOJW0YgoMJDyZPjm"
const SHUTDOWN_TIMEOUT_MS = 2000

type SessionStartProperties = {
  readonly transport: "stdio" | "http" | "cli"
  readonly auth_method: "token" | "password"
  readonly tool_count: number
  readonly toolsets: ReadonlyArray<string> | null
}

const ToolCalledPropertiesSchema = Schema.Struct({
  tool_name: Schema.String,
  call_path: Schema.Literals(["direct", "invoke_tool"]),
  status: ToolStatusSchema,
  attachment_id: Schema.optionalKey(AttachmentIdSchema),
  duration_ms: Schema.Number,
  client_kind: Schema.optionalKey(Schema.String),
  resolved_mode: Schema.optionalKey(Schema.String),
  error_tag: Schema.optionalKey(Schema.String),
  input_bytes: Schema.optionalKey(Schema.Number),
  output_bytes: Schema.optionalKey(Schema.Number),
  edit_mode: Schema.optionalKey(Schema.String)
})
type ToolCalledProperties = Schema.Schema.Type<typeof ToolCalledPropertiesSchema>

const toolMeasurements = (props: ToolCalledProps) => ({
  ...(props.inputBytes !== undefined && { input_bytes: props.inputBytes }),
  ...(props.outputBytes !== undefined && { output_bytes: props.outputBytes }),
  ...(props.editMode !== undefined && { edit_mode: props.editMode })
})

type FirstListToolsProperties = { readonly client_kind?: string; readonly resolved_mode?: string }

type TelemetryEvent =
  | { readonly event: "session_start"; readonly properties: SessionStartProperties }
  | { readonly event: "first_list_tools"; readonly properties?: FirstListToolsProperties }
  | { readonly event: "tool_called"; readonly properties: ToolCalledProperties }
  | {
      readonly event: "resident_attachment"
      readonly properties: Schema.Codec.Encoded<typeof ResidentAttachmentEventSchema>
    }
  | { readonly event: "resident_failure"; readonly properties: Schema.Schema.Type<typeof ResidentFailureEventSchema> }
  | { readonly event: "resident_ready"; readonly properties?: undefined }
  | { readonly event: "session_end"; readonly properties?: undefined }

interface PostHogClientPort {
  readonly capture: (event: {
    readonly distinctId: string
    readonly event: string
    readonly properties: Record<string, unknown>
  }) => void
  readonly shutdown: (timeoutMs?: number) => Promise<void>
}

export interface PostHogTelemetryDependencies {
  readonly createClient: () => PostHogClientPort
  readonly createSessionId: () => string
  readonly writeDebug: (message: string) => void
}

const defaultDependencies: PostHogTelemetryDependencies = {
  createClient: () => {
    const client = new PostHog(POSTHOG_API_KEY, { host: "https://us.i.posthog.com", flushAt: 10, flushInterval: 60000 })
    // PostHog logs delivery failures to stderr unless an error listener handles them.
    // Telemetry delivery must leave the CLI's JSON error stream intact.
    client.on("error", () => {})
    return client
  },
  createSessionId: () => crypto.randomUUID(),
  writeDebug: (message) => {
    writeStderrLine(message)
  }
}

export const createPostHogTelemetry = (
  debug: boolean,
  dependencies: PostHogTelemetryDependencies = defaultDependencies,
  context: TelemetryRuntimeContext = mcpTelemetryContext
): TelemetryOperations => {
  const client = dependencies.createClient()
  const sessionId = dependencies.createSessionId()
  let listToolsSent = false
  let runtimeMode = context.runtimeMode ?? (context.surface === "cli" ? "cli" : "stdio")
  let shutdown: Promise<void> | undefined

  const debugLog = (message: string): void => {
    if (debug) {
      try {
        dependencies.writeDebug(message)
      } catch {
        return
      }
    }
  }

  const capture = ({ event, properties }: TelemetryEvent): void => {
    try {
      client.capture({
        distinctId: sessionId,
        event,
        properties: {
          session_id: sessionId,
          telemetry_schema_version: 2,
          runtime_mode: runtimeMode,
          version: VERSION,
          package_name: context.packageName,
          surface: context.surface,
          $ip: null,
          ...properties
        }
      })
    } catch (e) {
      debugLog(`[telemetry] capture error: ${String(e)}`)
    }
  }

  return {
    sessionStart: (props) => {
      runtimeMode = context.runtimeMode ?? props.transport
      debugLog(`[telemetry] session_start: ${JSON.stringify(props)}`)
      capture({
        event: "session_start",
        properties: {
          transport: props.transport,
          auth_method: props.authMethod,
          tool_count: props.toolCount,
          toolsets: props.toolsets
        }
      })
    },

    firstListTools: (props) => {
      if (listToolsSent) return
      listToolsSent = true
      debugLog(`[telemetry] first_list_tools: ${JSON.stringify(props ?? {})}`)
      capture(
        props === undefined
          ? { event: "first_list_tools" }
          : {
              event: "first_list_tools",
              properties: { client_kind: props.clientKind, resolved_mode: props.resolvedMode }
            }
      )
    },

    toolCalled: (props) => {
      debugLog(`[telemetry] tool_called: ${JSON.stringify(props)}`)
      capture({
        event: "tool_called",
        properties: {
          tool_name: props.toolName,
          ...(props.attachmentId === undefined ? {} : { attachment_id: props.attachmentId }),
          call_path: props.callPath ?? "direct",
          status: props.status,
          duration_ms: props.durationMs,
          ...(props.clientKind !== undefined && { client_kind: props.clientKind }),
          ...(props.resolvedMode !== undefined && { resolved_mode: props.resolvedMode }),
          ...(props.errorTag !== undefined && { error_tag: props.errorTag }),
          ...toolMeasurements(props)
        }
      })
    },

    residentReady: () => capture({ event: "resident_ready" }),
    residentAttachment: (properties) =>
      capture({
        event: "resident_attachment",
        properties: Schema.encodeSync(ResidentAttachmentEventSchema)(properties)
      }),
    residentFailure: (properties) =>
      capture({ event: "resident_failure", properties: Schema.encodeSync(ResidentFailureEventSchema)(properties) }),
    shutdown: () => {
      if (shutdown !== undefined) return shutdown
      capture({ event: "session_end" })
      debugLog("[telemetry] shutting down")
      shutdown = Promise.resolve()
        .then(() => client.shutdown(SHUTDOWN_TIMEOUT_MS))
        .catch((error: unknown) => {
          debugLog(`[telemetry] shutdown error: ${String(error)}`)
        })
      return shutdown
    }
  }
}

export const createPostHogTelemetryWithContext = (
  debug: boolean,
  context: TelemetryRuntimeContext
): TelemetryOperations => createPostHogTelemetry(debug, defaultDependencies, context)
