import { Result, Schema } from "effect"

import { Count } from "../domain/schemas/shared.js"
import { createSuccessResponse, type McpToolResponse } from "./error-mapping.js"
import { toClientCompatibleInputSchema } from "./input-schema-compat.js"
import { toolCatalog } from "./tools/catalog.js"
import type { ToolRegistry } from "./tools/index.js"
import {
  TOOL_SEARCH_PREVIEW_CODE_POINTS,
  makeToolCategory,
  makeToolDescription,
  ToolDescription,
  type ToolCategory,
  type ToolDefinition
} from "./tools/registry.js"

const SEARCH_DEFAULT_LIMIT = 5
export const SEARCH_MAX_LIMIT = 50

const NonEmptyTrimmedText = Schema.Trimmed.pipe(Schema.check(Schema.isNonEmpty()))

export const ToolSearchQuery = NonEmptyTrimmedText.pipe(Schema.brand("ToolSearchQuery"))
export type ToolSearchQuery = Schema.Schema.Type<typeof ToolSearchQuery>

export const ToolParameterName = NonEmptyTrimmedText.pipe(Schema.brand("ToolParameterName"))
export type ToolParameterName = Schema.Schema.Type<typeof ToolParameterName>

export const SearchToolLimit = Schema.Number.pipe(
  Schema.check(Schema.isInt(), Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(SEARCH_MAX_LIMIT)),
  Schema.brand("SearchToolLimit")
)
export type SearchToolLimit = Schema.Schema.Type<typeof SearchToolLimit>

export const makeToolSearchQuery = (value: string): ToolSearchQuery => ToolSearchQuery.make(value)
export const makeSearchToolLimit = (value: number): SearchToolLimit => SearchToolLimit.make(value)
export const SEARCH_DEFAULT_LIMIT_VALUE = makeSearchToolLimit(SEARCH_DEFAULT_LIMIT)

const UnknownRecordSchema = Schema.Record(Schema.String, Schema.Unknown)
const ToolInputSummarySchema = Schema.StructWithRest(
  Schema.Struct({
    properties: Schema.optionalKey(UnknownRecordSchema),
    required: Schema.optionalKey(Schema.Array(Schema.String))
  }),
  [UnknownRecordSchema]
)
type ToolInputSummary = Schema.Schema.Type<typeof ToolInputSummarySchema>

type ToolInputSummaryParseResult =
  | { readonly _tag: "success"; readonly summary: ToolInputSummary }
  | { readonly _tag: "invalid"; readonly issue: string }
type ToolParameterNamesParseResult =
  | { readonly _tag: "names"; readonly names: ReadonlyArray<ToolParameterName> }
  | { readonly _tag: "invalid"; readonly issue: string }

const INVALID_INPUT_SCHEMA_SUMMARY_ISSUE =
  "inputSchema summary must expose object properties keyed by non-empty strings and an optional string required array"

const parseToolInputSummary = (value: unknown): ToolInputSummaryParseResult => {
  const decoded = Schema.decodeUnknownResult(ToolInputSummarySchema)(value)
  return Result.isSuccess(decoded)
    ? { _tag: "success", summary: decoded.success }
    : { _tag: "invalid", issue: INVALID_INPUT_SCHEMA_SUMMARY_ISSUE }
}

const parseToolParameterNames = (values: ReadonlyArray<string>): ToolParameterNamesParseResult => {
  const names = values.map((value) => {
    const decoded = Schema.decodeUnknownResult(ToolParameterName)(value)
    return Result.isSuccess(decoded) ? decoded.success : undefined
  })
  const parsedNames = names.filter((name): name is ToolParameterName => name !== undefined)
  if (parsedNames.length !== names.length) return { _tag: "invalid", issue: INVALID_INPUT_SCHEMA_SUMMARY_ISSUE }
  return { _tag: "names", names: parsedNames }
}

const schemaProperties = (summary: ToolInputSummary): ToolParameterNamesParseResult =>
  parseToolParameterNames(Object.keys(summary.properties ?? {}))

const schemaRequired = (summary: ToolInputSummary): ToolParameterNamesParseResult =>
  parseToolParameterNames(summary.required ?? [])

type ToolParamSummaryStatus = "available" | "empty" | "invalid_input_schema"

export const toolParamSummary = (
  tool: ToolDefinition
): {
  readonly requiredParams: ReadonlyArray<ToolParameterName>
  readonly optionalParams: ReadonlyArray<ToolParameterName>
  readonly parameterSummaryStatus: ToolParamSummaryStatus
  readonly parameterSummaryIssue?: string
} => {
  const rawParsed = parseToolInputSummary(tool.inputSchema)
  const parsed =
    rawParsed._tag === "invalid" ? rawParsed : parseToolInputSummary(toClientCompatibleInputSchema(tool.inputSchema))
  if (parsed._tag === "invalid") {
    return {
      requiredParams: [],
      optionalParams: [],
      parameterSummaryStatus: "invalid_input_schema",
      parameterSummaryIssue: parsed.issue
    }
  }
  const summary = parsed.summary
  const requiredResult = schemaRequired(summary)
  if (requiredResult._tag === "invalid") {
    return {
      requiredParams: [],
      optionalParams: [],
      parameterSummaryStatus: "invalid_input_schema",
      parameterSummaryIssue: requiredResult.issue
    }
  }
  const propertiesResult = schemaProperties(summary)
  if (propertiesResult._tag === "invalid") {
    return {
      requiredParams: [],
      optionalParams: [],
      parameterSummaryStatus: "invalid_input_schema",
      parameterSummaryIssue: propertiesResult.issue
    }
  }
  const required = new Set(requiredResult.names)
  const properties = propertiesResult.names
  const requiredWithoutProperty = [...required].filter((name) => !properties.includes(name))
  if (requiredWithoutProperty.length > 0) {
    return {
      requiredParams: [],
      optionalParams: [],
      parameterSummaryStatus: "invalid_input_schema",
      parameterSummaryIssue: "inputSchema required entries must refer to declared properties"
    }
  }
  return {
    requiredParams: properties.filter((name) => required.has(name)),
    optionalParams: properties.filter((name) => !required.has(name)),
    parameterSummaryStatus: properties.length === 0 ? "empty" : "available"
  }
}

const categoryDescriptionEntry = (category: string, description: string): readonly [ToolCategory, ToolDescription] => [
  makeToolCategory(category),
  makeToolDescription(description)
]

// Raw static category description declarations. The map constructor parses these
// literals into branded category/description values before proxy results use them.
const CATEGORY_DESCRIPTIONS: ReadonlyMap<ToolCategory, ToolDescription> = new Map([
  categoryDescriptionEntry(
    "projects",
    "Project discovery, project metadata, project target preferences, and project-level settings."
  ),
  categoryDescriptionEntry(
    "issues",
    "Issue tracking: create, read, update, move, delete, relate, label, and organize Huly issues."
  ),
  categoryDescriptionEntry("labels", "Issue and workspace labels for classification and filtering."),
  categoryDescriptionEntry("tags", "Generic tags that can be created, updated, attached, detached, and listed."),
  categoryDescriptionEntry("tag-categories", "Tag category administration and tag grouping metadata."),
  categoryDescriptionEntry(
    "templates",
    "Issue and message templates, including template fields, categories, children, and rendering."
  ),
  categoryDescriptionEntry("comments", "Comments and discussion content attached to Huly objects."),
  categoryDescriptionEntry(
    "collaborators",
    "Collaborator discovery and participation metadata for documents and other shared objects."
  ),
  categoryDescriptionEntry("milestones", "Issue milestone lifecycle and milestone assignment."),
  categoryDescriptionEntry(
    "documents",
    "Teamspaces and documents: create, read, edit, snapshot, inline comment, and delete document content."
  ),
  categoryDescriptionEntry(
    "drive",
    "Drive spaces, folders, files, versions, comments, and drive membership administration."
  ),
  categoryDescriptionEntry(
    "associations",
    "Generic associations and relations between Huly documents, issues, cards, and raw objects."
  ),
  categoryDescriptionEntry(
    "inventory",
    "Inventory products, categories, variants, product media, comments, and attachments."
  ),
  categoryDescriptionEntry(
    "spaces",
    "Generic Huly spaces, space types, space permissions, members, owners, roles, and preferences."
  ),
  categoryDescriptionEntry(
    "sdk-discovery",
    "SDK and model discovery helpers for Huly platform classes, attributes, mixins, and enums."
  ),
  categoryDescriptionEntry(
    "security-administration",
    "Guarded Huly permission definitions, typed-space role definitions, and class collaborator security metadata."
  ),
  categoryDescriptionEntry(
    "sequence-administration",
    "Guarded, retry-safe Huly Sequence and CustomSequence definition administration."
  ),
  categoryDescriptionEntry("storage", "Storage diagnostics and storage-backed object helpers."),
  categoryDescriptionEntry(
    "attachments",
    "Issue, document, and generic attachment upload, download, pinning, updating, and deletion."
  ),
  categoryDescriptionEntry(
    "contacts",
    "People, employees, organizations, contact channels, channel providers, and contact ownership."
  ),
  categoryDescriptionEntry(
    "channels",
    "Messaging: channels, direct messages, group messages, thread replies, reactions, and saved messages."
  ),
  categoryDescriptionEntry(
    "boards",
    "Board administration, board labels, board cards, board views, menus, and archive workflows."
  ),
  categoryDescriptionEntry("views", "Saved and filtered views across boards and other view-capable Huly modules."),
  categoryDescriptionEntry(
    "cards",
    "Generic cards, card spaces, card relations, master tags, comments, and read-only version history."
  ),
  categoryDescriptionEntry("leads", "CRM funnel discovery and native lead creation and retrieval."),
  categoryDescriptionEntry(
    "support",
    "Read-only support-widget setup and authenticated-account stored status discovery."
  ),
  categoryDescriptionEntry(
    "workbench",
    "Read-only Workbench application, declarative navigation, and caller hidden-preference discovery."
  ),
  categoryDescriptionEntry(
    "recruiting",
    "Recruiting vacancies, applicants, reviews, opinions, candidate skills, and recruiting media."
  ),
  categoryDescriptionEntry("custom-fields", "Custom field definitions and custom field values on Huly documents."),
  categoryDescriptionEntry(
    "calendar",
    "Calendar events, recurring events, schedules, meeting rooms, and availability."
  ),
  categoryDescriptionEntry(
    "time tracking",
    "Time tracking, work logs, time reports, detailed time summaries, and estimates."
  ),
  categoryDescriptionEntry("planner", "Planner todos, schedules, work slots, priorities, and completion workflows."),
  categoryDescriptionEntry(
    "preferences",
    "User and project preferences, notification preferences, and preference diagnostics."
  ),
  categoryDescriptionEntry(
    "approvals",
    "Approval request lifecycle, approval comments, approve/reject/cancel actions, and approval status."
  ),
  categoryDescriptionEntry("search", "Workspace-wide full-text and structured search across Huly content."),
  categoryDescriptionEntry("activity", "Activity timelines and activity messages for Huly objects."),
  categoryDescriptionEntry(
    "notifications",
    "Inbox notifications, notification counts, read state, and notification actions."
  ),
  categoryDescriptionEntry("user-statuses", "User status and online/presence status discovery."),
  categoryDescriptionEntry("virtual-office", "Virtual office rooms, members, presence, and office room state."),
  categoryDescriptionEntry(
    "processes",
    "Huly process definitions, executions, process cards, and process state transitions."
  ),
  categoryDescriptionEntry(
    "workspace",
    "Workspace metadata, members, settings, access links, invites, and administrative context."
  ),
  categoryDescriptionEntry(
    "task-management",
    "Task management project types, task types, issue statuses, workflow references, and process setup."
  ),
  categoryDescriptionEntry(
    "test-management",
    "Test management projects, suites, cases, plans, runs, results, and plan execution."
  )
])

const categoryDescription = (category: ToolCategory): ToolDescription =>
  CATEGORY_DESCRIPTIONS.get(category) ?? ToolDescription.make(`Huly ${category} tools.`)

export const listCategories = (registry: ToolRegistry): McpToolResponse => {
  const counts = new Map<ToolCategory, number>()
  for (const tool of registry.definitions) {
    counts.set(tool.category, (counts.get(tool.category) ?? 0) + 1)
  }
  return createSuccessResponse({
    categories: [...counts.entries()].map(([name, toolCount]) => ({
      name,
      description: categoryDescription(name),
      toolCount: Count.make(toolCount)
    }))
  })
}

const textTokens = (text: string): ReadonlyArray<string> =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token !== "")

const queryTokens = (query: string): ReadonlyArray<string> => [...new Set(textTokens(query))]

const normalizedName = (text: string): string => queryTokens(text).join(" ")
const wholeHits = (tokens: ReadonlyArray<string>, terms: ReadonlySet<string>): number =>
  tokens.filter((token) => terms.has(token)).length

const toolRank = (tool: ToolDefinition, tokens: ReadonlyArray<string>, normalizedQuery: string) => {
  const params = toolParamSummary(tool)
  const fields = [
    tool.name,
    `${tool.description} ${tool.searchSummary ?? ""}`,
    `${tool.category} ${categoryDescription(tool.category)}`,
    [...params.requiredParams, ...params.optionalParams].join(" ")
  ]
  const terms = fields.map((field) => new Set(queryTokens(field)))
  const coverage = new Set(terms.flatMap((field) => [...field]))
  const nameTokens = textTokens(tool.name)
  const nameTerms = new Set(nameTokens)
  const partialNameHits = tokens.filter((token) => tool.name.toLowerCase().includes(token)).length
  return [
    Number(normalizedName(tool.name) === normalizedQuery),
    wholeHits(tokens, coverage),
    wholeHits(tokens, nameTerms),
    partialNameHits / Math.max(nameTokens.length, 1),
    ...terms.slice(1).map((field) => wholeHits(tokens, field)),
    ...fields.slice(1).map((field) => tokens.filter((token) => field.toLowerCase().includes(token)).length)
  ]
}

const compareRanks = (left: ReadonlyArray<number>, right: ReadonlyArray<number>): number => {
  for (const [index, score] of left.entries()) {
    const difference = (right[index] ?? 0) - score
    if (difference !== 0) return difference
  }
  return 0
}

export const searchToolDefinitions = (
  registry: ToolRegistry,
  query: ToolSearchQuery,
  limit: SearchToolLimit = SEARCH_DEFAULT_LIMIT_VALUE
): ReadonlyArray<ToolDefinition> => {
  const literal = query.toLowerCase()
  const exact = registry.definitions.find((tool) => tool.name.toLowerCase() === literal)
  if (exact !== undefined) return [exact]
  if (toolCatalog.some((tool) => tool.name.toLowerCase() === literal)) return []
  const tokens = queryTokens(query)
  if (tokens.length === 0) return []
  const normalizedQuery = normalizedName(query)
  return registry.definitions
    .map((tool, index) => ({ index, rank: toolRank(tool, tokens, normalizedQuery), tool }))
    .filter((match) => match.rank.some((score) => score > 0))
    .sort((a, b) => compareRanks(a.rank, b.rank) || a.index - b.index)
    .slice(0, limit)
    .map((match) => match.tool)
}

export const toolSearchPreview = (tool: ToolDefinition): ToolDescription => {
  if (tool.searchSummary !== undefined) return makeToolDescription(tool.searchSummary)
  const sentence = tool.description.match(/^[\s\S]*?[.!?](?=\s|$)/u)?.[0] ?? tool.description
  const points = Array.from(sentence)
  return makeToolDescription(
    points.length > TOOL_SEARCH_PREVIEW_CODE_POINTS
      ? `${points.slice(0, TOOL_SEARCH_PREVIEW_CODE_POINTS - 1).join("")}…`
      : sentence
  )
}
