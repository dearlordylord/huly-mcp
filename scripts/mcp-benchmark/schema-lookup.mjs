import assert from "node:assert/strict"
import { toolRegistry } from "../../src/mcp/tools/index.js"
import { resolveAnnotations } from "../../src/mcp/tools/index.js"
import { assertEqual, assertSuccess, median } from "./measure.mjs"

export const schemaLookupScenario = async (runtime, expected) => {
  if (runtime.exposure.context.resolvedMode !== "proxy") return []
  const names = expected.schemaTools.filter((name) => runtime.visibleNames.has(name))
  for (const name of names) {
    const response = await runtime.call(
      "get_tool_schema",
      { toolName: name, includeOutputSchema: true },
      { label: `schema-output:${name}` }
    )
    const value = assertSuccess(response, `schema-output:${name}`)
    const definition = toolRegistry.tools.get(name)
    assertEqual(value, {
      name,
      category: definition.category,
      description: definition.description,
      inputSchema: definition.inputSchema,
      annotations: resolveAnnotations(definition),
      outputSchema: definition.outputSchema
    }, `schema-output:${name}: complete registered contract`)
  }
  return [{ task: "schema-output-opt-in", returnedIds: names, semanticChecks: ["complete registered output", "exact raw input", "full metadata", "text and structured parity"] }]
}

export const schemaLookupBudget = (candidate, baseline) => {
  const current = candidate.profiles.find((profile) => profile.name === "auto-codex")
  const previous = baseline.profiles.find((profile) => profile.name === "auto-codex")
  assert.ok(current && previous, "schema lookup budget requires auto-codex profiles")
  const historical = previous.calls.filter((call) => call.label.startsWith("schema:"))
  const calls = historical.map((before) => {
    const after = current.calls.find((call) => call.label === before.label)
    const optIn = current.calls.find((call) => call.label === before.label.replace("schema:", "schema-output:"))
    assert.ok(after && optIn, `missing default or opt-in schema lookup ${before.label}`)
    return { name: before.arguments.toolName, baselineTokens: before.structuredResult.tokens, defaultTokens: after.structuredResult.tokens, optInTokens: optIn.structuredResult.tokens }
  })
  assert.equal(calls.length, 5, "frozen five-tool schema sample")
  const baselineMedianTokens = median(calls.map((call) => call.baselineTokens))
  const defaultMedianTokens = median(calls.map((call) => call.defaultTokens))
  const optInMedianTokens = median(calls.map((call) => call.optInTokens))
  const reduction = 1 - defaultMedianTokens / baselineMedianTokens
  assert.ok(reduction >= 0.5, `default schema lookup median must fall at least 50%: ${defaultMedianTokens}/${baselineMedianTokens}`)
  return { schemaLookup: { baselineMedianTokens, defaultMedianTokens, optInMedianTokens, reduction, calls } }
}
