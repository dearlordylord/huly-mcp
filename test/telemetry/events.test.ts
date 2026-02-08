import { describe, expect, it } from "vitest"

import type { TelemetryEventProperties } from "../../src/telemetry/events.js"
import { ALWAYS_SENT_PROPERTIES, TELEMETRY_ENV_VARS, TELEMETRY_EVENTS } from "../../src/telemetry/events.js"

describe("Telemetry event registry", () => {
  it("has exactly 4 events", () => {
    expect(TELEMETRY_EVENTS).toHaveLength(4)
  })

  it("has no duplicate event names", () => {
    const names = TELEMETRY_EVENTS.map((e) => e.event)
    expect(new Set(names).size).toBe(names.length)
  })

  it("every event has a non-empty description", () => {
    for (const ev of TELEMETRY_EVENTS) {
      expect(ev.description.length).toBeGreaterThan(0)
    }
  })

  it("properties have consistent required flags", () => {
    for (const ev of TELEMETRY_EVENTS) {
      for (const p of ev.properties) {
        expect(typeof p.required).toBe("boolean")
        expect(p.name.length).toBeGreaterThan(0)
        expect(p.type.length).toBeGreaterThan(0)
        expect(p.description.length).toBeGreaterThan(0)
      }
    }
  })

  it("session_start and tool_called have properties, others do not", () => {
    const withProps = TELEMETRY_EVENTS.filter((e) => e.properties.length > 0).map((e) => e.event)
    expect(withProps).toEqual(["session_start", "tool_called"])
  })

  it("ALWAYS_SENT_PROPERTIES has session_id and version", () => {
    const names = ALWAYS_SENT_PROPERTIES.map((p) => p.name)
    expect(names).toContain("session_id")
    expect(names).toContain("version")
  })

  it("TELEMETRY_ENV_VARS has opt-out and debug vars", () => {
    const names = TELEMETRY_ENV_VARS.map((v) => v.name)
    expect(names).toContain("HULY_MCP_TELEMETRY")
    expect(names).toContain("HULY_MCP_TELEMETRY_DEBUG")
  })

  it("TelemetryEventProperties keys match registry property names", () => {
    const typeMapKeys: Record<string, ReadonlyArray<string>> = {
      session_start: ["transport", "auth_method", "tool_count", "toolsets"] satisfies ReadonlyArray<
        keyof NonNullable<TelemetryEventProperties["session_start"]>
      >,
      first_list_tools: [],
      tool_called: ["tool_name", "status", "duration_ms", "error_tag"] satisfies ReadonlyArray<
        keyof NonNullable<TelemetryEventProperties["tool_called"]>
      >,
      session_end: []
    }
    for (const ev of TELEMETRY_EVENTS) {
      const registryNames = ev.properties.map((p) => p.name)
      expect(registryNames).toEqual(typeMapKeys[ev.event])
    }
  })
})
