import type { ChatMessage } from "@hcengineering/chunter"
import { SortingOrder } from "@hcengineering/core"
import type { Issue } from "@hcengineering/tracker"
import { Effect, Schema } from "effect"

import { CommentSchema } from "../../domain/schemas/comments.js"
import {
  DEFAULT_CONTEXT_COMMENT_LIMIT,
  DEFAULT_CONTEXT_CHILD_LIMIT,
  DEFAULT_CONTEXT_RELATION_LIMIT,
  ContextChildGroupSchema,
  ContextCommentGroupSchema,
  contextGroup,
  type ContextLimit,
  type GetIssueContextParams,
  type GetIssueContextResult
} from "../../domain/schemas/issue-context.js"
import type { HulyClient, HulyClientError } from "../client.js"
import type { Diagnostics } from "../diagnostics.js"
import type {
  HulyModelMetadataError,
  IssueNotFoundError,
  ProjectNotFoundError,
  IssueContextIncompleteError
} from "../errors.js"
import { HulyDataInvalidError } from "../errors.js"
import { chunter, contact, tracker } from "../huly-plugins.js"
import { issueCompactProjection } from "./issue-compact.js"
import {
  readResolvedIssueDetail,
  resolveIssueDetail,
  resolveStatusName,
  type ResolvedIssueDetail
} from "./issues-read.js"
import { optionalMarkupToMarkdown } from "./markup.js"
import { hulyQuery, withLookup } from "./query-helpers.js"
import { readBoundedIssueRelations } from "./relations-read.js"

const readRecentComments = Effect.fn("getIssueContext.comments")(function* (
  { client, issue }: ResolvedIssueDetail,
  limit: ContextLimit
): Effect.fn.Return<GetIssueContextResult["comments"], HulyClientError | HulyDataInvalidError> {
  const messages = yield* client.findAll<ChatMessage>(
    chunter.class.ChatMessage,
    hulyQuery<ChatMessage>({ attachedTo: issue._id, attachedToClass: tracker.class.Issue }),
    { limit: limit + 1, sort: { createdOn: SortingOrder.Descending, _id: SortingOrder.Ascending } }
  )
  const selected = messages
    .slice(0, limit)
    .sort(
      (left, right) =>
        (left.createdOn ?? 0) - (right.createdOn ?? 0) ||
        (left._id < right._id ? SortingOrder.Descending : left._id > right._id ? SortingOrder.Ascending : 0)
    )
  const items = yield* Effect.forEach(
    selected,
    (message) =>
      Effect.gen(function* () {
        const body = yield* optionalMarkupToMarkdown(message.message, client.markupUrlConfig, "", {
          operation: "getIssueContext",
          entity: "comment body"
        })
        return yield* Schema.decodeEffect(CommentSchema)({
          id: message._id,
          body,
          authorId: message.modifiedBy,
          createdOn: message.createdOn,
          modifiedOn: message.modifiedOn,
          editedOn: message.editedOn
        }).pipe(
          Effect.mapError(
            (cause) => new HulyDataInvalidError({ operation: "getIssueContext", entity: "comment", cause })
          )
        )
      }),
    { concurrency: 4 }
  )
  return yield* Schema.decodeEffect(ContextCommentGroupSchema)({ items, limit, hasMore: messages.length > limit }).pipe(
    Effect.mapError((cause) => new HulyDataInvalidError({ operation: "getIssueContext", entity: "comments", cause }))
  )
})

const readChildren = Effect.fn("getIssueContext.children")(function* (
  { client, issue, project, statuses }: ResolvedIssueDetail,
  limit: ContextLimit
): Effect.fn.Return<GetIssueContextResult["children"], HulyClientError | HulyDataInvalidError> {
  const children = yield* client.findAll<Issue>(
    tracker.class.Issue,
    hulyQuery<Issue>({ space: project._id, attachedTo: issue._id }),
    withLookup<Issue>(
      { limit: limit + 1, sort: { modifiedOn: SortingOrder.Descending, _id: SortingOrder.Ascending } },
      { assignee: contact.class.Person }
    )
  )
  return yield* Schema.decodeEffect(ContextChildGroupSchema)(
    contextGroup(
      children.map((child) => issueCompactProjection(child, resolveStatusName(statuses, child.status))),
      limit
    )
  ).pipe(
    Effect.mapError((cause) => new HulyDataInvalidError({ operation: "getIssueContext", entity: "children", cause }))
  )
})

type IssueContextError =
  | HulyClientError
  | HulyDataInvalidError
  | HulyModelMetadataError
  | IssueNotFoundError
  | ProjectNotFoundError
  | IssueContextIncompleteError
export const getIssueContext = Effect.fn("getIssueContext")(function* (
  params: GetIssueContextParams
): Effect.fn.Return<GetIssueContextResult, IssueContextError, HulyClient | Diagnostics> {
  const resolved = yield* resolveIssueDetail(params)
  const commentLimit = params.commentLimit ?? DEFAULT_CONTEXT_COMMENT_LIMIT
  const childLimit = params.childLimit ?? DEFAULT_CONTEXT_CHILD_LIMIT
  const relationLimit = params.relationLimit ?? DEFAULT_CONTEXT_RELATION_LIMIT
  return yield* Effect.all(
    {
      issue: readResolvedIssueDetail(resolved),
      comments: readRecentComments(resolved, commentLimit),
      children: readChildren(resolved, childLimit),
      relations: readBoundedIssueRelations(resolved.client, resolved.issue, relationLimit)
    },
    { concurrency: 4 }
  )
})
