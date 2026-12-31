import { Schema } from "effect"

import { IssuePrioritySchema } from "./issue-priority.js"
import { IssueComponentRefSchema } from "./issue-component-ref.js"
import { clearableText } from "./clearable.js"
import { toDraft07JsonSchema } from "./json-schema.js"
import {
  assertUpdateFields,
  atLeastOneUpdateFieldMessage,
  ColorCode,
  Count,
  DEFAULT_COLOR_INDEX,
  Email,
  hasAtLeastOneDefined,
  IssueId,
  IssueIdentifier,
  MAX_COLOR_INDEX,
  MilestoneId,
  MilestoneLabel,
  NonEmptyString,
  PersonId,
  PersonName,
  PersonRefInput,
  ProjectIdentifier,
  StatusName,
  Timestamp,
  withAtLeastOneRequired
} from "./shared.js"
import { type KnownStatusCategoryValue, TaskTypeRefSchema } from "./task-management.js"
import { PositiveTimeHours, timeHoursDescription } from "./time.js"

export { DEFAULT_ISSUE_PRIORITY, IssuePrioritySchema, IssuePriorityValues } from "./issue-priority.js"
export type { IssuePriority } from "./issue-priority.js"

export type IssueStatusCategoryFilter = KnownStatusCategoryValue

export const LabelSchema = Schema.Struct({
  title: NonEmptyString.annotate({ description: "Human-readable label title." }),
  color: Schema.optional(
    ColorCode.annotate({ description: "Huly palette color when the attached label reference contains a valid color." })
  )
}).annotate({
  title: "Label",
  description: "Human-readable issue label summary projected from a Huly label attachment."
})

export type Label = Schema.Schema.Type<typeof LabelSchema>

export const PersonRefSchema = Schema.Struct({
  id: PersonId.annotate({ description: "Stable Huly Person ID, never a SocialIdentity ID." }),
  name: Schema.optionalKey(PersonName),
  email: Schema.optionalKey(Email)
}).annotate({ title: "PersonRef", description: "Stable person reference with optional readable identity metadata." })

export type PersonRef = Schema.Schema.Type<typeof PersonRefSchema>

const timestampDescription = (label: string, clearHint: string) =>
  `${label} as Unix timestamp in milliseconds (e.g., 1719792000000 for 2024-07-01), ${clearHint}`

const timestampParam = (label: string, clearHint: string) =>
  Schema.optional(Schema.NullOr(Timestamp).annotate({ description: timestampDescription(label, clearHint) }))

export const IssueMilestoneRefSchema = Schema.Struct({ id: MilestoneId, label: MilestoneLabel }).annotate({
  title: "IssueMilestoneRef",
  description: "Stable ID and human-readable label for the issue's assigned milestone."
})

export type IssueMilestoneRef = Schema.Schema.Type<typeof IssueMilestoneRefSchema>

const IssueIdOutputSchema = IssueId.annotate({
  description:
    "Raw Huly issue _id. For raw objectId/objectClass tools, pair this with objectClass 'tracker:class:Issue'. Prefer friendly issue locators when a tool provides them."
})

const IssueCompactFields = {
  issueId: IssueIdOutputSchema,
  identifier: IssueIdentifier,
  title: Schema.String,
  status: StatusName,
  priority: Schema.optionalKey(IssuePrioritySchema),
  assignee: Schema.optionalKey(PersonName)
}
// Preserve excess keys until the exact-key check rejects them, including inside a list union.
export const IssueCompactSchema = Schema.StructWithRest(Schema.Struct(IssueCompactFields), [
  Schema.Record(Schema.String, Schema.Unknown)
])
  .annotate({
    title: "IssueCompact",
    description: "Compact issue identity and workflow state.",
    jsonSchema: { additionalProperties: false }
  })
  .pipe(
    Schema.check(
      Schema.makeFilter(
        (row) =>
          Object.keys(row).every((key) => Object.hasOwn(IssueCompactFields, key)) ||
          "Compact rows contain only compact fields"
      )
    )
  )
export type IssueCompact = Schema.Schema.Type<typeof IssueCompactSchema>

export const IssueSummarySchema = Schema.Struct({
  issueId: IssueIdOutputSchema,
  identifier: IssueIdentifier,
  // String, not NonEmptyString: Huly allows storing issues with empty titles
  title: Schema.String,
  status: StatusName,
  priority: Schema.optional(IssuePrioritySchema),
  assignee: Schema.optional(PersonName),
  creator: Schema.optionalKey(PersonRefSchema),
  parentIssue: Schema.optional(IssueIdentifier),
  subIssues: Schema.optional(Count),
  labels: Schema.Array(LabelSchema).annotate({
    description:
      "Attached labels sorted by title. Empty when no usable label attachments exist; duplicate titles are collapsed case-insensitively, preferring a reference with a valid color."
  }),
  milestone: Schema.optionalKey(IssueMilestoneRefSchema),
  modifiedOn: Schema.optional(Timestamp)
}).annotate({ title: "IssueSummary", description: "Issue summary for list operations" })

export type IssueSummary = Schema.Schema.Type<typeof IssueSummarySchema>

export const IssueSchema = Schema.Struct({
  issueId: IssueIdOutputSchema,
  identifier: IssueIdentifier,
  // String, not NonEmptyString: Huly allows storing issues with empty titles
  title: Schema.String,
  description: Schema.optional(Schema.String),
  status: StatusName,
  priority: Schema.optional(IssuePrioritySchema),
  assignee: Schema.optional(PersonName),
  assigneeRef: Schema.optional(PersonRefSchema),
  creator: Schema.optionalKey(PersonRefSchema),
  labels: Schema.Array(LabelSchema).annotate({
    description:
      "Attached labels sorted by title. Empty when no usable label attachments exist; duplicate titles are collapsed case-insensitively, preferring a reference with a valid color."
  }),
  milestone: Schema.optionalKey(IssueMilestoneRefSchema),
  component: Schema.optionalKey(IssueComponentRefSchema),
  project: ProjectIdentifier,
  parentIssue: Schema.optional(IssueIdentifier),
  subIssues: Schema.optional(Count),
  modifiedOn: Schema.optional(Timestamp),
  createdOn: Schema.optional(Timestamp),
  startDate: Schema.optional(Schema.NullOr(Timestamp)),
  dueDate: Schema.optional(Schema.NullOr(Timestamp)),
  estimation: Schema.optional(PositiveTimeHours.annotate({ description: timeHoursDescription("Issue estimation") }))
}).annotate({ title: "Issue", description: "Full issue with all fields" })

export type Issue = Schema.Schema.Type<typeof IssueSchema>

export {
  IssueStateSchema,
  type IssueState,
  ListIssuesParamsSchema,
  type ListIssuesParams,
  type ListIssuesInput,
  listIssuesParamsJsonSchema,
  parseListIssuesParams
} from "./issues-list.js"

export const GetIssueParamsSchema = Schema.Struct({
  project: ProjectIdentifier.annotate({ description: "Project identifier (e.g., 'HULY')" }),
  identifier: IssueIdentifier.annotate({
    description: "Issue identifier, number, or stable issue ID. Stable IDs resolve after project movement."
  })
}).annotate({
  title: "GetIssueParams",
  description:
    "Read by identifier/number within project, or by stable issue ID across the workspace. When a stable ID moved, returns its actual project. The supplied project must exist."
})

export type GetIssueParams = Schema.Schema.Type<typeof GetIssueParamsSchema>

export const CreateIssueParamsSchema = Schema.Struct({
  project: ProjectIdentifier.annotate({ description: "Project identifier (e.g., 'HULY')" }),
  title: NonEmptyString.annotate({ description: "Issue title" }),
  description: Schema.optional(
    Schema.String.annotate({
      description:
        "Issue description in markdown. Markdown links to current-workspace Huly browse URLs with _class, _id, and label become native Huly references. External URLs and other-workspace browse URLs stay normal links."
    })
  ),
  priority: Schema.optional(
    IssuePrioritySchema.annotate({ description: "Issue priority (urgent, high, medium, low, no-priority)" })
  ),
  assignee: Schema.optional(
    PersonRefInput.annotate({ description: "Assignee email, Person display name, or exact agent UserProfile title" })
  ),
  status: Schema.optional(
    StatusName.annotate({ description: "Initial status (uses project default if not specified)" })
  ),
  taskType: Schema.optional(
    TaskTypeRefSchema.annotate({
      description:
        "Issue/task type ID or display name. Resolved within the target project's project type; use list_task_types or get_project_type to discover valid values. If omitted, creates the default Issue type."
    })
  ),
  parentIssue: Schema.optional(
    IssueIdentifier.annotate({
      description:
        "Parent issue identifier (e.g., 'HULY-42') to create as a sub-issue. Omit to create a native top-level issue."
    })
  ),
  startDate: timestampParam("Issue start date", "or null to leave unscheduled"),
  dueDate: timestampParam("Due date", "or null to clear"),
  estimation: Schema.optional(PositiveTimeHours.annotate({ description: timeHoursDescription("Time estimation") }))
}).annotate({ title: "CreateIssueParams", description: "Parameters for creating an issue" })

export type CreateIssueParams = Schema.Schema.Type<typeof CreateIssueParamsSchema>

export const UPDATE_ISSUE_FIELDS = [
  "title",
  "description",
  "priority",
  "assignee",
  "status",
  "taskType",
  "startDate",
  "dueDate",
  "estimation"
] as const satisfies ReadonlyArray<
  "title" | "description" | "priority" | "assignee" | "status" | "taskType" | "startDate" | "dueDate" | "estimation"
>

export const UpdateIssueParamsSchema = Schema.Struct({
  project: ProjectIdentifier.annotate({ description: "Project identifier (e.g., 'HULY')" }),
  identifier: IssueIdentifier.annotate({ description: "Issue identifier (e.g., 'HULY-123')" }),
  title: Schema.optional(NonEmptyString.annotate({ description: "New issue title" })),
  description: Schema.optional(
    clearableText(
      "New issue description in markdown. Markdown links to current-workspace Huly browse URLs with _class, _id, and label become native Huly references. External URLs and other-workspace browse URLs stay normal links."
    )
  ),
  priority: Schema.optional(IssuePrioritySchema.annotate({ description: "New issue priority" })),
  assignee: Schema.optional(
    Schema.NullOr(PersonRefInput).annotate({
      description: "New assignee email, Person display name, or exact agent UserProfile title (null to unassign)"
    })
  ),
  status: Schema.optional(StatusName.annotate({ description: "New status" })),
  taskType: Schema.optional(
    TaskTypeRefSchema.annotate({
      description:
        "New issue/task type ID or display name. Resolved within the target project's project type; status is preserved only if valid for that task type. Use list_task_types or get_project_type to discover valid values."
    })
  ),
  startDate: timestampParam("New issue start date", "or null to unschedule"),
  dueDate: timestampParam("Due date", "or null to clear"),
  estimation: Schema.optional(
    Schema.NullOr(PositiveTimeHours).annotate({
      description: `${timeHoursDescription("Time estimation")} Use null to clear.`
    })
  )
})
  .pipe(
    Schema.check(
      Schema.makeFilter((params) =>
        hasAtLeastOneDefined(params, UPDATE_ISSUE_FIELDS)
          ? undefined
          : atLeastOneUpdateFieldMessage(UPDATE_ISSUE_FIELDS)
      )
    )
  )
  .annotate({
    title: "UpdateIssueParams",
    description: `Parameters for updating an issue. ${atLeastOneUpdateFieldMessage(UPDATE_ISSUE_FIELDS)}`
  })

export type UpdateIssueParams = Schema.Schema.Type<typeof UpdateIssueParamsSchema>
assertUpdateFields<UpdateIssueParams>()(["project", "identifier"], UPDATE_ISSUE_FIELDS)

export const AddLabelParamsSchema = Schema.Struct({
  project: ProjectIdentifier.annotate({ description: "Project identifier (e.g., 'HULY')" }),
  identifier: IssueIdentifier.annotate({ description: "Issue identifier (e.g., 'HULY-123')" }),
  label: NonEmptyString.annotate({ description: "Label name to add" }),
  color: Schema.optional(
    ColorCode.annotate({
      description: `Huly platform color palette index from 0 through ${MAX_COLOR_INDEX} (default: ${DEFAULT_COLOR_INDEX})`
    })
  )
}).annotate({ title: "AddLabelParams", description: "Parameters for adding a label to an issue" })

export type AddLabelParams = Schema.Schema.Type<typeof AddLabelParamsSchema>

export const DeleteIssueParamsSchema = Schema.Struct({
  project: ProjectIdentifier.annotate({ description: "Project identifier (e.g., 'HULY')" }),
  identifier: IssueIdentifier.annotate({ description: "Issue identifier (e.g., 'HULY-123')" })
}).annotate({ title: "DeleteIssueParams", description: "Parameters for deleting an issue" })

export type DeleteIssueParams = Schema.Schema.Type<typeof DeleteIssueParamsSchema>

export const RemoveLabelParamsSchema = Schema.Struct({
  project: ProjectIdentifier.annotate({ description: "Project identifier (e.g., 'HULY')" }),
  identifier: IssueIdentifier.annotate({ description: "Issue identifier (e.g., 'HULY-123')" }),
  label: NonEmptyString.annotate({ description: "Label name to remove" })
}).annotate({ title: "RemoveLabelParams", description: "Parameters for removing a label from an issue" })

export type RemoveLabelParams = Schema.Schema.Type<typeof RemoveLabelParamsSchema>

export {
  MoveIssueParamsSchema,
  type MoveIssueParams,
  moveIssueParamsJsonSchema,
  parseMoveIssueParams
} from "./issue-movement.js"

export const getIssueParamsJsonSchema = toDraft07JsonSchema(GetIssueParamsSchema)
export const createIssueParamsJsonSchema = toDraft07JsonSchema(CreateIssueParamsSchema)
export const updateIssueParamsJsonSchema = withAtLeastOneRequired(
  toDraft07JsonSchema(UpdateIssueParamsSchema),
  UPDATE_ISSUE_FIELDS
)
export const addLabelParamsJsonSchema = toDraft07JsonSchema(AddLabelParamsSchema)
export const removeLabelParamsJsonSchema = toDraft07JsonSchema(RemoveLabelParamsSchema)
export const deleteIssueParamsJsonSchema = toDraft07JsonSchema(DeleteIssueParamsSchema)

export const parseIssue = Schema.decodeUnknownEffect(IssueSchema)
export const parseIssueSummary = Schema.decodeUnknownEffect(IssueSummarySchema)
export const parseGetIssueParams = Schema.decodeUnknownEffect(GetIssueParamsSchema)
export const parseCreateIssueParams = Schema.decodeUnknownEffect(CreateIssueParamsSchema)
export const parseUpdateIssueParams = Schema.decodeUnknownEffect(UpdateIssueParamsSchema)
export const parseAddLabelParams = Schema.decodeUnknownEffect(AddLabelParamsSchema)
export const parseRemoveLabelParams = Schema.decodeUnknownEffect(RemoveLabelParamsSchema)
export const parseDeleteIssueParams = Schema.decodeUnknownEffect(DeleteIssueParamsSchema)
