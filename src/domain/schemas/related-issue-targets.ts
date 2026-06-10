import { JSONSchema, Schema } from "effect"

import type { ListTotal } from "./shared.js"
import {
  DEFAULT_LIMIT,
  DocId,
  hasAtLeastOneDefined,
  hasMutuallyExclusiveFields,
  LimitParam,
  ObjectClassName,
  ProjectIdentifier,
  SpaceId,
  SpaceIdentifier,
  Timestamp
} from "./shared.js"

export const RelatedIssueTargetId = DocId.pipe(Schema.brand("RelatedIssueTargetId"))
export type RelatedIssueTargetId = Schema.Schema.Type<typeof RelatedIssueTargetId>

export const RelatedIssueTargetRuleSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("spaceRule"),
    spaceId: SpaceId,
    spaceName: Schema.optional(SpaceIdentifier),
    spaceClass: Schema.optional(ObjectClassName)
  }),
  Schema.Struct({
    kind: Schema.Literal("classRule"),
    objectClass: ObjectClassName
  })
).annotations({
  title: "RelatedIssueTargetRule",
  description: "Rule that selects which objects use a default related issue target project."
})
export type RelatedIssueTargetRule = Schema.Schema.Type<typeof RelatedIssueTargetRuleSchema>

export const RelatedIssueTargetSchema = Schema.Struct({
  targetId: RelatedIssueTargetId,
  rule: RelatedIssueTargetRuleSchema,
  targetProject: Schema.NullOr(ProjectIdentifier),
  createdOn: Schema.optional(Timestamp),
  modifiedOn: Schema.optional(Timestamp)
}).annotations({
  title: "RelatedIssueTarget",
  description: "Huly tracker RelatedIssueTarget rule."
})
export type RelatedIssueTarget = Schema.Schema.Type<typeof RelatedIssueTargetSchema>

export const ListRelatedIssueTargetsParamsSchema = Schema.Struct({
  space: Schema.optional(SpaceIdentifier.annotations({
    description: "Optional space name or ID. When provided, returns only the matching spaceRule target."
  })),
  objectClass: Schema.optional(ObjectClassName.annotations({
    description: "Optional exact Huly object class ID. When provided, returns only the matching classRule target."
  })),
  limit: Schema.optional(LimitParam.annotations({
    description: `Maximum number of related issue targets to return (default: ${DEFAULT_LIMIT}).`
  }))
}).pipe(
  Schema.filter((params) =>
    hasMutuallyExclusiveFields(params, ["space", "objectClass"])
      ? "Provide only one of space or objectClass."
      : undefined
  )
).annotations({
  title: "ListRelatedIssueTargetsParams",
  description: "List related issue target rules. Filter by either a space locator or an exact object class ID."
})
export type ListRelatedIssueTargetsParams = Schema.Schema.Type<typeof ListRelatedIssueTargetsParamsSchema>

const RelatedIssueTargetLocatorFields = {
  space: Schema.optional(SpaceIdentifier.annotations({
    description: "Space name or ID for a spaceRule. Space rules can be created or updated by this tool."
  })),
  objectClass: Schema.optional(ObjectClassName.annotations({
    description:
      "Exact Huly object class ID for an existing classRule. Class rules can only have their target project updated."
  }))
}

const validateRelatedIssueTargetLocator = (
  params: { readonly space?: unknown; readonly objectClass?: unknown }
): string | undefined => {
  if (!hasAtLeastOneDefined(params, ["space", "objectClass"])) {
    return "Provide one of space or objectClass."
  }
  if (hasMutuallyExclusiveFields(params, ["space", "objectClass"])) {
    return "Provide only one of space or objectClass."
  }
  return undefined
}

export const SetRelatedIssueTargetParamsSchema = Schema.Struct({
  ...RelatedIssueTargetLocatorFields,
  targetProject: Schema.NullOr(ProjectIdentifier).annotations({
    description: "Target project identifier, or null to leave matching related issues with no default target project."
  })
}).pipe(
  Schema.filter(validateRelatedIssueTargetLocator)
).annotations({
  title: "SetRelatedIssueTargetParams",
  description:
    "Create/update a spaceRule target or update an existing classRule target. Class rules are not created by this tool."
})
export type SetRelatedIssueTargetParams = Schema.Schema.Type<typeof SetRelatedIssueTargetParamsSchema>

export const DeleteRelatedIssueSpaceTargetParamsSchema = Schema.Struct({
  space: SpaceIdentifier.annotations({
    description: "Space name or ID whose spaceRule related issue target should be deleted."
  })
}).annotations({
  title: "DeleteRelatedIssueSpaceTargetParams",
  description: "Delete a spaceRule related issue target. Class rules cannot be deleted by this tool."
})
export type DeleteRelatedIssueSpaceTargetParams = Schema.Schema.Type<typeof DeleteRelatedIssueSpaceTargetParamsSchema>

export interface ListRelatedIssueTargetsResult {
  readonly targets: ReadonlyArray<RelatedIssueTarget>
  readonly total: ListTotal
}

export interface SetRelatedIssueTargetResult {
  readonly target: RelatedIssueTarget
  readonly created: boolean
}

export interface DeleteRelatedIssueSpaceTargetResult {
  readonly targetId: RelatedIssueTargetId
  readonly deleted: boolean
}

export const listRelatedIssueTargetsParamsJsonSchema = JSONSchema.make(ListRelatedIssueTargetsParamsSchema)
export const setRelatedIssueTargetParamsJsonSchema = JSONSchema.make(SetRelatedIssueTargetParamsSchema)
export const deleteRelatedIssueSpaceTargetParamsJsonSchema = JSONSchema.make(DeleteRelatedIssueSpaceTargetParamsSchema)

export const parseListRelatedIssueTargetsParams = Schema.decodeUnknown(ListRelatedIssueTargetsParamsSchema)
export const parseSetRelatedIssueTargetParams = Schema.decodeUnknown(SetRelatedIssueTargetParamsSchema)
export const parseDeleteRelatedIssueSpaceTargetParams = Schema.decodeUnknown(
  DeleteRelatedIssueSpaceTargetParamsSchema
)
