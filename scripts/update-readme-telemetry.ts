#!/usr/bin/env tsx

import { readFileSync, writeFileSync } from "fs"
import { join } from "path"

import { ALWAYS_SENT_PROPERTIES, TELEMETRY_ENV_VARS, TELEMETRY_EVENTS } from "../src/telemetry/events.js"

const generateTelemetrySection = (): string => {
  let out = "## Telemetry\n\n"
  out += "This server collects **anonymous, non-identifiable** telemetry to understand usage patterns. "
  out += "No personal data, workspace content, or issue details are ever sent.\n\n"

  out += "### Events\n\n"
  out += "| Event | Description |\n"
  out += "|-------|-------------|\n"
  for (const ev of TELEMETRY_EVENTS) {
    out += `| \`${ev.event}\` | ${ev.description} |\n`
  }
  out += "\n"

  const eventsWithProps = TELEMETRY_EVENTS.filter((e) => e.properties.length > 0)
  if (eventsWithProps.length > 0) {
    out += "### Event Properties\n\n"
    for (const ev of eventsWithProps) {
      out += `**\`${ev.event}\`**\n\n`
      out += "| Property | Type | Required | Description |\n"
      out += "|----------|------|----------|-------------|\n"
      for (const p of ev.properties) {
        out += `| \`${p.name}\` | \`${p.type}\` | ${p.required ? "Yes" : "No"} | ${p.description} |\n`
      }
      out += "\n"
    }
  }

  out += "**Always sent with every event:** "
  out += ALWAYS_SENT_PROPERTIES.map((p) => `\`${p.name}\` (${p.description.toLowerCase().replace(/\.$/, "")})`).join(", ")
  out += ".\n\n"

  out += "### Opt-Out\n\n"
  out += "| Variable | Default | Description |\n"
  out += "|----------|---------|-------------|\n"
  for (const v of TELEMETRY_ENV_VARS) {
    out += `| \`${v.name}\` | \`${v.default}\` | ${v.description} |\n`
  }
  out += "\n"

  return out
}

const updateReadme = (): void => {
  const readmePath = join(process.cwd(), "README.md")
  const content = readFileSync(readmePath, "utf-8")

  const startMarker = "<!-- telemetry:start -->"
  const endMarker = "<!-- telemetry:end -->"

  const startIdx = content.indexOf(startMarker)
  const endIdx = content.indexOf(endMarker)

  if (startIdx === -1 || endIdx === -1) {
    console.error("Error: Could not find telemetry markers in README.md")
    console.error("Please add <!-- telemetry:start --> and <!-- telemetry:end --> markers.")
    process.exit(1)
  }

  const section = generateTelemetrySection()

  const before = content.substring(0, startIdx + startMarker.length)
  const after = content.substring(endIdx)

  const newContent = `${before}\n${section}${after}`

  writeFileSync(readmePath, newContent, "utf-8")
  console.log(`README.md updated with ${TELEMETRY_EVENTS.length} telemetry events`)
}

updateReadme()
