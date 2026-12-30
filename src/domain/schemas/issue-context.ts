import { Schema } from "effect"

import { CommentSchema } from "./comments.js"
import { GetIssueParamsSchema, IssueCompactSchema, IssueSchema } from "./issues.js"
import { toDraft07JsonSchema } from "./json-schema.js"
import { DocumentRelationEntryWireSchema, RelationEntryWireSchema } from "./relations.js"

export const MAX_CONTEXT_LIMIT = 50
export const DEFAULT_CONTEXT_COMMENT_LIMIT = 10
export const DEFAULT_CONTEXT_CHILD_LIMIT = 20
export const DEFAULT_CONTEXT_RELATION_LIMIT = 20

export const ContextLimit = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(MAX_CONTEXT_LIMIT)
)
export type ContextLimit = Schema.Schema.Type<typeof ContextLimit>

export const GetIssueContextParamsSchema = Schema.Struct({
  ...GetIssueParamsSchema.fields,
  commentLimit: Schema.optionalKey(ContextLimit).annotate({
    description: `Newest comments to return, 1–${MAX_CONTEXT_LIMIT}; default ${DEFAULT_CONTEXT_COMMENT_LIMIT}. Displayed chronologically with full bodies.`
  }),
  childLimit: Schema.optionalKey(ContextLimit).annotate({
    description: `Children to return, 1–${MAX_CONTEXT_LIMIT}; default ${DEFAULT_CONTEXT_CHILD_LIMIT}. Latest modification first.`
  }),
  relationLimit: Schema.optionalKey(ContextLimit).annotate({
    description: `Rows per independent relation group, 1–${MAX_CONTEXT_LIMIT}; default ${DEFAULT_CONTEXT_RELATION_LIMIT}.`
  })
})
export type GetIssueContextParams = Schema.Schema.Type<typeof GetIssueContextParamsSchema>
export const parseGetIssueContextParams = Schema.decodeUnknownEffect(GetIssueContextParamsSchema)
export const getIssueContextParamsJsonSchema = toDraft07JsonSchema(GetIssueContextParamsSchema)

export const ContextCommentGroupSchema = Schema.Struct({
  items: Schema.Array(CommentSchema),
  limit: ContextLimit,
  hasMore: Schema.Boolean
})
export const ContextChildGroupSchema = Schema.Struct({
  items: Schema.Array(IssueCompactSchema),
  limit: ContextLimit,
  hasMore: Schema.Boolean
})
const IssueRelationGroupSchema = Schema.Struct({
  items: Schema.Array(RelationEntryWireSchema),
  limit: ContextLimit,
  hasMore: Schema.Boolean
})
const DocumentRelationGroupSchema = Schema.Struct({
  items: Schema.Array(DocumentRelationEntryWireSchema),
  limit: ContextLimit,
  hasMore: Schema.Boolean
})
export const ContextRelationsSchema = Schema.Struct({
  blockedBy: IssueRelationGroupSchema,
  blocks: IssueRelationGroupSchema,
  relations: IssueRelationGroupSchema,
  documents: DocumentRelationGroupSchema
})
export const GetIssueContextResultSchema = Schema.Struct({
  issue: IssueSchema,
  comments: ContextCommentGroupSchema,
  children: ContextChildGroupSchema,
  relations: ContextRelationsSchema
})
export type GetIssueContextResult = Schema.Schema.Type<typeof GetIssueContextResultSchema>

export const contextGroup = <T>(rows: ReadonlyArray<T>, limit: ContextLimit) => ({
  items: rows.slice(0, limit),
  limit,
  hasMore: rows.length > limit
})
