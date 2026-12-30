import { Schema } from "effect"
import { describe, expect, it } from "vitest"

import { toolSearchPreview } from "../../src/mcp/proxy-tool-catalog.js"
import {
  handleProxyToolCall,
  makeSearchToolLimit,
  makeToolSearchQuery,
  searchToolDefinitions
} from "../../src/mcp/proxy-tools.js"
import { toolCatalog, ToolCatalogSchema } from "../../src/mcp/tools/catalog.js"
import { assertExists } from "../../src/utils/assertions.js"
import { createScopedRegistry, toolRegistry, type ToolRegistry } from "../../src/mcp/tools/index.js"
import {
  createToolDefinition,
  makeToolCategory,
  makeToolName,
  ToolSearchSummary,
  type ToolDefinition
} from "../../src/mcp/tools/registry.js"

const definition = (name: string, description = "A test operation."): ToolDefinition =>
  createToolDefinition({
    name,
    description,
    inputSchema: { type: "object", properties: {} },
    outputSchema: { type: "object", properties: {} },
    category: "test"
  })

const registryOf = (definitions: ReadonlyArray<ToolDefinition>): ToolRegistry => ({
  tools: new Map(),
  definitions,
  handleToolCall: async () => null
})

const searchNames = (query: string, registry = toolRegistry) =>
  searchToolDefinitions(registry, makeToolSearchQuery(query)).map((tool) => tool.name)

const search = (args: unknown, registry = toolRegistry) =>
  handleProxyToolCall({ toolName: makeToolName("search_tools"), args, proxyCandidateRegistry: registry })

describe("proxy search ranking and previews", () => {
  it.each([
    ["get issue", "get_issue"],
    ["list issues", "list_issues"],
    ["open issues", "list_issues"],
    ["move issue", "move_issue"],
    ["assign issue", "update_issue"],
    ["calendar", "list_calendars"]
  ])("finds the intended tracker operation for %s", (query, expected) => {
    expect(searchNames(query)).toContain(expected)
    if (query === "get issue") expect(searchNames(query)[0]).toBe("get_issue")
  })

  it("normalizes case and separators while literal names return one match", () => {
    expect(searchNames("GET_ISSUE")).toEqual(["get_issue"])
    expect(searchNames("GET---ISSUE")[0]).toBe("get_issue")
    expect(searchNames("get issue issue get")).toEqual(searchNames("get issue"))
    expect(searchNames("!!!")).toEqual([])
  })

  it("ranks distinct whole coverage before field relevance and partial matches", () => {
    const registry = registryOf([
      definition("target_issues", "A partial match."),
      definition("get_fixture", "Read one issue."),
      definition("issue_fixture", "An unrelated item.")
    ])
    expect(searchNames("get issue", registry)).toEqual(["get_fixture", "issue_fixture", "target_issues"])
  })

  it("compares description, category and parameter relevance in order", () => {
    const registry = registryOf([
      { ...definition("fixture_a"), inputSchema: { properties: { needle: {} } } },
      { ...definition("fixture_b"), category: makeToolCategory("needle") },
      definition("fixture_c", "A needle operation.")
    ])
    expect(searchNames("needle", registry)).toEqual(["fixture_c", "fixture_b", "fixture_a"])
  })

  it("ranks whole metadata relevance before partial-name density", () => {
    const registry = registryOf([
      definition("delete_label", "Delete an item."),
      { ...definition("delete_issue_template", "Delete an item."), category: makeToolCategory("delete") }
    ])
    expect(searchNames("delete", registry)).toEqual(["delete_issue_template", "delete_label"])
  })

  it("preserves registry order when all relevance scores tie", () => {
    const first = definition("delete_first", "Delete an item.")
    const second = definition("delete_other", "Delete an item.")
    expect(searchNames("delete", registryOf([first, second]))).toEqual(["delete_first", "delete_other"])
    expect(searchNames("delete", registryOf([second, first]))).toEqual(["delete_other", "delete_first"])
  })

  it("keeps full metadata searchable beyond the returned preview", async () => {
    const registry = registryOf([definition("read_fixture", "Read the record. A zirconium detail is available.")])
    const response = await search({ query: "zirconium" }, registry)
    expect(response?.structuredContent).toMatchObject({ result: { matches: [{ description: "Read the record." }] } })
  })

  it("defaults to five and accepts explicit limits from one through fifty", async () => {
    const registry = registryOf(Array.from({ length: 60 }, (_, index) => definition(`fixture_${index}`)))
    expect(searchToolDefinitions(registry, makeToolSearchQuery("fixture"))).toHaveLength(5)
    expect(searchToolDefinitions(registry, makeToolSearchQuery("fixture"), makeSearchToolLimit(1))).toHaveLength(1)
    expect(searchToolDefinitions(registry, makeToolSearchQuery("fixture"), makeSearchToolLimit(50))).toHaveLength(50)
    for (const limit of [0, 51, 1.5, "5"]) expect((await search({ query: "issue", limit }))?.isError).toBe(true)
    for (const query of ["", " "]) expect((await search({ query }))?.isError).toBe(true)
  })

  it("does not reveal a hidden exact match", async () => {
    const scoped = createScopedRegistry({
      filteringActive: true,
      categories: new Set([makeToolCategory("no-category")]),
      toolNames: new Set([makeToolName("list_projects")])
    })
    expect(searchNames("get_issue", scoped)).toEqual([])
    expect((await search({ query: "get_issue" }, scoped))?.structuredContent).toEqual({ result: { matches: [] } })
  })

  it("returns all parameter names and invalid-schema diagnostics through dispatch", async () => {
    const registry = registryOf([
      {
        ...definition("valid_fixture"),
        inputSchema: { properties: { required: {}, optional: {} }, required: ["required"] }
      },
      { ...definition("invalid_fixture"), inputSchema: { properties: { " ": {} } } }
    ])
    const response = await search({ query: "fixture" }, registry)
    expect(response?.structuredContent).toMatchObject({
      result: {
        matches: [
          {
            name: "valid_fixture",
            requiredParams: ["required"],
            optionalParams: ["optional"],
            parameterSummaryStatus: "available"
          },
          {
            name: "invalid_fixture",
            requiredParams: [],
            optionalParams: [],
            parameterSummaryStatus: "invalid_input_schema",
            parameterSummaryIssue: expect.any(String)
          }
        ]
      }
    })
  })

  it("clips first sentences at 160 Unicode code points including the ellipsis", () => {
    const long = definition("read_fixture", `${"😀".repeat(170)}. More text.`)
    const preview = toolSearchPreview(long)
    expect(Array.from(preview)).toHaveLength(160)
    expect(preview).toBe(`${"😀".repeat(159)}…`)
    expect(toolSearchPreview(definition("short", "Read a record. More text."))).toBe("Read a record.")
    expect(toolSearchPreview(definition("unpunctuated", "Read a record"))).toBe("Read a record")
    expect(toolSearchPreview(definition("boundary", "😀".repeat(160)))).toBe("😀".repeat(160))
  })

  it("retains full native and lookup descriptions beside authored previews", async () => {
    const tool = assertExists(
      toolRegistry.definitions.find((entry) => entry.name === "move_issue"),
      "Missing move_issue"
    )
    const response = await handleProxyToolCall({
      toolName: makeToolName("get_tool_schema"),
      args: { toolName: "move_issue" },
      proxyCandidateRegistry: toolRegistry
    })
    expect(response?.structuredContent).toMatchObject({ result: { description: tool.description } })
    expect(toolSearchPreview(tool)).not.toBe(tool.description)
    expect(tool.description).toContain("Cross-project movement supports complete compatible trees")
  })

  it("rejects invalid authored summaries at construction and catalog boundaries", () => {
    const catalogEntry = assertExists(toolCatalog[0], "Missing catalog fixture")
    for (const summary of ["", " ", " padded ", "x".repeat(161)]) {
      expect(() => createToolDefinition({ ...definition("invalid_summary"), searchSummary: summary })).toThrow()
      expect(() => Schema.decodeUnknownSync(ToolCatalogSchema)([{ ...catalogEntry, searchSummary: summary }])).toThrow()
    }
    expect(Schema.decodeUnknownSync(ToolSearchSummary)("😀".repeat(160))).toBe("😀".repeat(160))
  })

  it("retains explicit execution guards and irreversible intent across the catalog", () => {
    for (const tool of toolRegistry.definitions) {
      const preview = toolSearchPreview(tool)
      expect(Array.from(preview).length, tool.name).toBeLessThanOrEqual(160)
      for (const guard of ["confirm=true", "execute=true"]) {
        if (tool.description.includes(guard)) expect(preview, tool.name).toContain(guard)
      }
      if (/cannot be undone/iu.test(tool.description)) {
        expect(preview, tool.name).toMatch(/permanently|cannot be undone/iu)
      }
    }
  })

  it.each([
    ["update_issue", /assign or unassign/u],
    ["move_issue", /Never auto-retry an uncertain move/u],
    ["delete_issue", /cannot be undone/u],
    ["delete_project", /orphaned/u],
    ["delete_department", /permanently delete descendants/u],
    ["delete_huly_permission", /confirm=true required/u],
    ["delete_lead", /changed counts are refused/u],
    ["delete_todo", /change its issue status/u],
    ["remove_issue_label", /without deleting/u]
  ])("preserves target and mutation intent for %s", (name, warning) => {
    const tool = assertExists(
      toolRegistry.definitions.find((entry) => entry.name === name),
      `Missing ${name}`
    )
    expect(toolSearchPreview(tool)).toMatch(warning)
    expect(Array.from(toolSearchPreview(tool)).length).toBeLessThanOrEqual(160)
  })
})
