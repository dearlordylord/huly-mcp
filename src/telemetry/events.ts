type TelemetryPropertyDef = {
  readonly name: string
  readonly type: string
  readonly description: string
  readonly required: boolean
}

type TelemetryEventDef = {
  readonly event: string
  readonly description: string
  readonly properties: ReadonlyArray<TelemetryPropertyDef>
}

export const TELEMETRY_EVENTS = [
  {
    event: "session_start",
    description: "Fired once when the MCP server starts and connects to Huly.",
    properties: [
      { name: "transport", type: "\"stdio\" | \"http\"", description: "MCP transport mode.", required: true },
      {
        name: "auth_method",
        type: "\"token\" | \"password\"",
        description: "Authentication method used.",
        required: true
      },
      { name: "tool_count", type: "number", description: "Number of tools exposed.", required: true },
      {
        name: "toolsets",
        type: "string[] | null",
        description: "TOOLSETS filter value, or null if unset.",
        required: true
      }
    ]
  },
  {
    event: "first_list_tools",
    description: "Fired once when a client first requests the tool list (indicates an active session).",
    properties: []
  },
  {
    event: "tool_called",
    description: "Fired on every tool invocation.",
    properties: [
      { name: "tool_name", type: "string", description: "Name of the tool invoked.", required: true },
      {
        name: "status",
        type: "\"success\" | \"error\"",
        description: "Whether the call succeeded or failed.",
        required: true
      },
      { name: "duration_ms", type: "number", description: "Wall-clock duration in milliseconds.", required: true },
      {
        name: "error_tag",
        type: "string",
        description: "Error classification tag (e.g. HulyConnectionError).",
        required: false
      }
    ]
  },
  {
    event: "session_end",
    description: "Fired when the MCP server shuts down.",
    properties: []
  }
] as const satisfies ReadonlyArray<TelemetryEventDef>

export type TelemetryEventName = typeof TELEMETRY_EVENTS[number]["event"]

export type TelemetryEventProperties = {
  readonly [E in TelemetryEventName]: E extends "session_start" ? {
      readonly transport: "stdio" | "http"
      readonly auth_method: "token" | "password"
      readonly tool_count: number
      readonly toolsets: ReadonlyArray<string> | null
    }
    : E extends "tool_called" ? {
        readonly tool_name: string
        readonly status: "success" | "error"
        readonly duration_ms: number
        readonly error_tag?: string
      }
    : undefined
}

export const ALWAYS_SENT_PROPERTIES = [
  { name: "session_id", type: "string", description: "Random UUID per session. Not linked to user identity." },
  { name: "version", type: "string", description: "Package version." }
] as const

export const TELEMETRY_ENV_VARS = [
  { name: "HULY_MCP_TELEMETRY", default: "1", description: "Set to `0` to disable all telemetry." },
  { name: "HULY_MCP_TELEMETRY_DEBUG", default: "0", description: "Set to `1` to log telemetry events to stderr." }
] as const
