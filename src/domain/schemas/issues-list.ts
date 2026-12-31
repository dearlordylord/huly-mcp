import { Schema } from "effect"

import { toDraft07JsonSchema } from "./json-schema.js"
import {
  ComponentIdentifier,
  DEFAULT_LIMIT,
  enumValuesDescription,
  IssueIdentifier,
  LimitParam,
  MilestoneIdentifier,
  NonEmptyString,
  PersonRefInput,
  ProjectIdentifier,
  StatusName
} from "./shared.js"
import { KnownStatusCategoryValueSchema, StatusCategoryValues } from "./task-management.js"

export const IssueStateSchema = Schema.Literals(["open", "closed", "all"])
export type IssueState = Schema.Schema.Type<typeof IssueStateSchema>

const ListIssuesParamsBase = Schema.Struct({
  project: ProjectIdentifier.annotate({ description: "Project identifier (e.g., 'HULY')" }),
  view: Schema.optionalKey(
    Schema.Literals(["summary", "compact"]).annotate({
      description:
        "Result view. Defaults to summary with creator, milestone and labels. Compact retains stable IDs, title, status, and available priority/assignee while skipping unused metadata reads."
    })
  ),
  state: Schema.optionalKey(
    IssueStateSchema.annotate({
      description:
        "Filter workflow state: open (UnStarted, ToDo, Active), closed (Won, Lost), or all. Cannot combine with status or statusCategory. Omit to preserve existing status selection."
    })
  ),
  status: Schema.optional(
    StatusName.annotate({ description: "Filter by exact workflow status name. Does not accept category aliases." })
  ),
  statusCategory: Schema.optional(
    KnownStatusCategoryValueSchema.annotate({
      description: `Filter by Huly SDK task.statusCategory key: ${enumValuesDescription(
        StatusCategoryValues
      )}. Use status for exact project-specific status names.`
    })
  ),
  assignee: Schema.optional(
    PersonRefInput.annotate({
      description: "Filter by assignee email, Person display name, or exact agent UserProfile title"
    })
  ),
  creator: Schema.optional(
    PersonRefInput.annotate({
      description:
        "Filter by creator using a raw Person ID, exact email address, or exact display name. Ambiguous exact display names are rejected; unknown people return an empty list."
    })
  ),
  parentIssue: Schema.optional(
    IssueIdentifier.annotate({ description: "Filter to children of this parent issue (e.g., 'HULY-42')" })
  ),
  titleSearch: Schema.optional(
    Schema.String.annotate({
      description: "Search issues by title substring (case-insensitive). Mutually exclusive with titleRegex."
    })
  ),
  titleRegex: Schema.optional(
    Schema.String.annotate({
      description:
        "Filter issues by title using Huly $regex. On the supported Postgres backend this is SQL SIMILAR TO, not JavaScript RegExp; matching is case-sensitive and the pattern must match the whole title: use '%' for any string (e.g., '%BUG%' contains, 'BUG%' prefix). Mutually exclusive with titleSearch; use titleSearch for simple substring matching."
    })
  ),
  descriptionSearch: Schema.optional(
    Schema.String.annotate({ description: "Search issues by description content (fulltext search)" })
  ),
  component: Schema.optional(ComponentIdentifier.annotate({ description: "Filter by component ID or label" })),
  label: Schema.optional(
    NonEmptyString.annotate({
      description:
        "Filter by an attached human-readable label title. Matching is exact after trimming and case-insensitive; duplicate attachments do not duplicate issues."
    })
  ),
  milestone: Schema.optional(MilestoneIdentifier).annotate({
    description:
      "Milestone ID or exact project-scoped label after trimming and case-insensitive matching. Mutually exclusive with hasMilestone."
  }),
  hasMilestone: Schema.optional(
    Schema.Boolean.annotate({
      description:
        "Filter by milestone presence. true = only scheduled issues, false = only issues without a milestone."
    })
  ),
  hasAssignee: Schema.optional(
    Schema.Boolean.annotate({
      description: "Filter by assignee presence. true = only assigned issues, false = only unassigned issues."
    })
  ),
  hasDueDate: Schema.optional(
    Schema.Boolean.annotate({
      description: "Filter by due date presence. true = only issues with a due date, false = only issues without."
    })
  ),
  hasComponent: Schema.optional(
    Schema.Boolean.annotate({
      description: "Filter by component presence. true = only issues with a component, false = only issues without."
    })
  ),
  isTopLevel: Schema.optional(
    Schema.Boolean.annotate({
      description: "When true, only return top-level issues (not sub-issues). false or omitted returns all issues."
    })
  ),
  limit: Schema.optional(
    LimitParam.annotate({ description: `Maximum number of issues to return (default: ${DEFAULT_LIMIT})` })
  )
})

type ListIssuesParamsBase = Schema.Schema.Type<typeof ListIssuesParamsBase>

interface ExclusiveListIssueFields {
  readonly left: keyof ListIssuesParamsBase
  readonly right: keyof ListIssuesParamsBase
  readonly message: string
}

const EXCLUSIVE_LIST_ISSUE_FIELDS: ReadonlyArray<ExclusiveListIssueFields> = [
  {
    left: "titleSearch",
    right: "titleRegex",
    message: "Cannot provide both 'titleSearch' and 'titleRegex'. Use one or the other."
  },
  {
    left: "status",
    right: "statusCategory",
    message:
      "Cannot provide both 'status' and 'statusCategory'. Use status for exact workflow status names or statusCategory for Huly workflow categories."
  },
  {
    left: "assignee",
    right: "hasAssignee",
    message: "Cannot provide both 'assignee' and 'hasAssignee'. Use one or the other."
  },
  {
    left: "component",
    right: "hasComponent",
    message: "Cannot provide both 'component' and 'hasComponent'. Use one or the other."
  },
  {
    left: "milestone",
    right: "hasMilestone",
    message: "Cannot provide both 'milestone' and 'hasMilestone'. Use one or the other."
  }
]

const exclusiveListIssueFieldsError = (params: ListIssuesParamsBase): string | undefined =>
  EXCLUSIVE_LIST_ISSUE_FIELDS.find(({ left, right }) => params[left] !== undefined && params[right] !== undefined)
    ?.message

const parentScopeError = (params: ListIssuesParamsBase): string | undefined =>
  params.parentIssue !== undefined && params.isTopLevel === true
    ? "Cannot provide both 'parentIssue' and 'isTopLevel: true'. parentIssue requests children; isTopLevel requests parentless issues."
    : undefined

const stateSelectorError = (params: ListIssuesParamsBase): string | undefined =>
  params.state !== undefined && (params.status !== undefined || params.statusCategory !== undefined)
    ? "Cannot combine 'state' with 'status' or 'statusCategory'. Use state (open, closed, all), status for an exact workflow name, or statusCategory (UnStarted, ToDo, Active, Won, Lost)."
    : undefined

const listIssuesValidationError = (params: ListIssuesParamsBase): string | undefined =>
  stateSelectorError(params) ?? exclusiveListIssueFieldsError(params) ?? parentScopeError(params)

export const ListIssuesParamsSchema = ListIssuesParamsBase.pipe(
  Schema.check(Schema.makeFilter(listIssuesValidationError)),
  Schema.brand("ParsedListIssuesParams")
).annotate({ title: "ListIssuesParams", description: "Parameters for listing issues" })

export type ListIssuesParams = Schema.Schema.Type<typeof ListIssuesParamsSchema>
export type ListIssuesInput = Schema.Codec.Encoded<typeof ListIssuesParamsSchema>

export const listIssuesParamsJsonSchema = toDraft07JsonSchema(ListIssuesParamsSchema)
export const parseListIssuesParams = Schema.decodeUnknownEffect(ListIssuesParamsSchema)
