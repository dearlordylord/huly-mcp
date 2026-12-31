import { SortingOrder, type RelatedDocument } from "@hcengineering/core"
import type { Document as HulyDocument, Teamspace as HulyTeamspace } from "@hcengineering/document"
import type { Issue as HulyIssue } from "@hcengineering/tracker"
import { Effect, Schema } from "effect"
import { ContextRelationsSchema, type ContextLimit, contextGroup } from "../../domain/schemas/issue-context.js"
import {
  ListIssueRelationsResultSchema,
  type DocumentRelationEntry,
  type ListIssueRelationsParams,
  type ListIssueRelationsResult,
  type RelationEntry
} from "../../domain/schemas/relations.js"
import {
  Count,
  DocumentId,
  IssueId,
  IssueIdentifier,
  type TeamspaceId,
  TeamspaceIdentifier
} from "../../domain/schemas/shared.js"
import { IssueRelationMetadataDegradedWarningCode } from "../../domain/schemas/tool-warnings.js"
import { assertAt } from "../../utils/assertions.js"
import type { HulyClient, HulyClientError, HulyClientOperations } from "../client.js"
import { Diagnostics } from "../diagnostics.js"
import {
  HulyDataInvalidError,
  IssueContextIncompleteError,
  type HulyModelMetadataError,
  type IssueNotFoundError,
  type ProjectNotFoundError
} from "../errors.js"
import { documentPlugin, tracker } from "../huly-plugins.js"
import {
  type HulyDocumentRelationMetadata,
  type HulyRelatedDocumentMetadata,
  parseHulyDocumentRelationMetadata,
  parseHulyIssueRelationMetadata,
  parseHulyRelatedDocumentMetadata,
  parseHulyTeamspaceMetadata
} from "../model-metadata.js"
import { findProjectAndIssue } from "./issues-shared.js"
import { hulyQuery } from "./query-helpers.js"
import { hasRelationById, makeRelatedDocEntry } from "./relations-shared.js"
import { toRef } from "./sdk-boundary.js"

type RelationError =
  | HulyClientError
  | ProjectNotFoundError
  | IssueNotFoundError
  | HulyModelMetadataError
  | HulyDataInvalidError
  | IssueContextIncompleteError
const toIssueIdentifier = (value: string): IssueIdentifier => IssueIdentifier.make(value)
const toIssueId = (value: string): IssueId => IssueId.make(value)
const toTeamspaceIdentifier = (value: string): TeamspaceIdentifier => TeamspaceIdentifier.make(value)
const makeRelatedDoc = (issue: HulyIssue): RelatedDocument => makeRelatedDocEntry(issue._id, tracker.class.Issue)

interface PartitionedIssueRelations {
  readonly documentRelations: Array<RelatedDocument>
  readonly issueRelations: Array<RelatedDocument>
}

interface DocumentRelationProjection {
  readonly entries: Array<DocumentRelationEntry>
  readonly degradedCount: number
}

interface ResolvedDocumentRelation {
  readonly document: HulyDocument
  readonly metadata: HulyDocumentRelationMetadata
}

const documentRelationEntryProjection = (
  relation: HulyRelatedDocumentMetadata,
  documentId: DocumentId,
  resolved: ResolvedDocumentRelation | undefined,
  teamspaceNames: ReadonlyMap<TeamspaceId, TeamspaceIdentifier>
) => {
  const teamspaceName = resolved === undefined ? undefined : teamspaceNames.get(resolved.metadata.teamspaceId)
  return {
    entry: {
      title: resolved?.document.title ?? String(relation.id),
      teamspace: toTeamspaceIdentifier(
        resolved === undefined ? String(relation.id) : (teamspaceName ?? String(resolved.metadata.teamspaceId))
      ),
      _id: documentId,
      _class: relation.class
    },
    degraded: resolved === undefined || teamspaceName === undefined
  }
}

const partitionIssueRelations = (relations: ReadonlyArray<RelatedDocument>): PartitionedIssueRelations => {
  const documentRelations: Array<RelatedDocument> = []
  const issueRelations: Array<RelatedDocument> = []
  const documentClass = String(documentPlugin.class.Document)
  for (const relation of relations) {
    ;(String(relation._class) === documentClass ? documentRelations : issueRelations).push(relation)
  }
  return { documentRelations, issueRelations }
}

const loadIssueIdentifiers = (
  client: HulyClientOperations,
  relations: ReadonlyArray<RelatedDocument>
): Effect.Effect<ReadonlyMap<IssueId, IssueIdentifier>, HulyClientError | HulyModelMetadataError> =>
  Effect.gen(function* () {
    if (relations.length === 0) return new Map<IssueId, IssueIdentifier>()
    const issues = yield* client.findAll<HulyIssue>(
      tracker.class.Issue,
      hulyQuery<HulyIssue>({ _id: { $in: relations.map((relation) => toRef<HulyIssue>(relation._id)) } })
    )
    const metadata = yield* Effect.forEach(issues, parseHulyIssueRelationMetadata)
    return new Map<IssueId, IssueIdentifier>(metadata.map((issue) => [issue.id, issue.identifier]))
  })

const loadTeamspaceNames = (
  client: HulyClientOperations,
  documents: ReadonlyArray<HulyDocument>
): Effect.Effect<ReadonlyMap<TeamspaceId, TeamspaceIdentifier>, HulyClientError | HulyModelMetadataError> =>
  Effect.gen(function* () {
    const spaceIds = [...new Set(documents.map((document) => document.space))]
    if (spaceIds.length === 0) return new Map<TeamspaceId, TeamspaceIdentifier>()
    const teamspaces = yield* client.findAll<HulyTeamspace>(
      documentPlugin.class.Teamspace,
      hulyQuery<HulyTeamspace>({ _id: { $in: spaceIds.map(toRef<HulyTeamspace>) } })
    )
    const metadata = yield* Effect.forEach(teamspaces, parseHulyTeamspaceMetadata)
    return new Map<TeamspaceId, TeamspaceIdentifier>(metadata.map((teamspace) => [teamspace.id, teamspace.name]))
  })

const loadDocumentRelationEntries = (
  client: HulyClientOperations,
  relations: ReadonlyArray<RelatedDocument>
): Effect.Effect<DocumentRelationProjection, HulyClientError | HulyModelMetadataError> =>
  Effect.gen(function* () {
    if (relations.length === 0) return { entries: [], degradedCount: 0 }
    const documents = yield* client.findAll<HulyDocument>(
      documentPlugin.class.Document,
      hulyQuery<HulyDocument>({ _id: { $in: relations.map((relation) => toRef<HulyDocument>(relation._id)) } })
    )
    const documentMetadata = yield* Effect.forEach(documents, parseHulyDocumentRelationMetadata)
    const resolvedDocumentsById = new Map(
      documentMetadata.map((metadata, index) => [
        String(metadata.id),
        { document: assertAt(documents, index), metadata }
      ])
    )
    const teamspaceNames = yield* loadTeamspaceNames(client, documents)
    const projections = yield* Effect.forEach(relations, (relation) =>
      Effect.gen(function* () {
        const relationMetadata = yield* parseHulyRelatedDocumentMetadata(relation)
        // DocId and DocumentId share the same non-empty runtime contract; the related-document parser proved it.
        const documentId = DocumentId.make(relationMetadata.id)
        return documentRelationEntryProjection(
          relationMetadata,
          documentId,
          resolvedDocumentsById.get(String(relationMetadata.id)),
          teamspaceNames
        )
      })
    )
    return {
      entries: projections.map((projection) => projection.entry),
      degradedCount: projections.filter((projection) => projection.degraded).length
    }
  })

export const listIssueRelations = (
  params: ListIssueRelationsParams
): Effect.Effect<ListIssueRelationsResult, RelationError, HulyClient | Diagnostics> =>
  Effect.gen(function* () {
    const { client, issue } = yield* findProjectAndIssue({
      project: params.project,
      identifier: params.issueIdentifier
    })
    return yield* readRelations(client, issue).pipe(
      Effect.flatMap((result) =>
        Schema.decodeUnknownEffect(ListIssueRelationsResultSchema)(result).pipe(
          Effect.mapError(
            (cause) => new HulyDataInvalidError({ operation: "listIssueRelations", entity: "relations", cause })
          )
        )
      )
    )
  })

type ContextRelations = Schema.Schema.Type<typeof ContextRelationsSchema>
type ReadRelationsResult = ListIssueRelationsResult | ContextRelations
const readRelations = Effect.fn("readResolvedIssueRelations")(function* (
  client: HulyClientOperations,
  issue: HulyIssue,
  limit?: ContextLimit
): Effect.fn.Return<ReadRelationsResult, RelationError, Diagnostics> {
  const issueMetadata = yield* parseHulyIssueRelationMetadata(issue)

  const blockedByAll = issue.blockedBy ?? []
  const blockedByRefs = limit === undefined ? blockedByAll : blockedByAll.slice(0, limit)
  const allRelations = partitionIssueRelations(issue.relations ?? [])
  const relationsRefs =
    limit === undefined
      ? (issue.relations ?? [])
      : [...allRelations.issueRelations.slice(0, limit), ...allRelations.documentRelations.slice(0, limit)]
  const blockedByMetadata = yield* Effect.forEach(blockedByRefs, parseHulyRelatedDocumentMetadata)
  const relationsMetadata = yield* Effect.forEach(relationsRefs, parseHulyRelatedDocumentMetadata)

  const { documentRelations, issueRelations } = partitionIssueRelations(relationsRefs)

  const idToIdentifier = yield* loadIssueIdentifiers(client, [...blockedByRefs, ...issueRelations])

  const toEntry = (metadata: (typeof blockedByMetadata)[number]) => {
    const id = toIssueId(metadata.id)
    const identifier = idToIdentifier.get(id)
    return {
      entry: { identifier: toIssueIdentifier(identifier ?? String(id)), _id: id, _class: metadata.class },
      degraded: identifier === undefined
    }
  }

  // Huly stores "source blocks target" on the target issue as a RelatedDocument
  // in `blockedBy`. Live local-Huly verification for PR #48 showed that querying
  // `{ "blockedBy._id": issue._id }` returns no rows, so the implementation uses
  // the stored shape directly and keeps the exact-id filter below as a guard.
  // The REST backend returns no matches when this RelatedDocument predicate has an inclusion projection.
  const blocks = yield* readInverseBlocks(client, issue, issueMetadata.id, limit)

  const documentProjection = yield* loadDocumentRelationEntries(client, documentRelations)

  const blockedByProjections = blockedByMetadata.map(toEntry)
  const issueRelationIds = new Set(issueRelations.map((relation) => String(relation._id)))
  const relationProjections = relationsMetadata
    .filter((metadata) => issueRelationIds.has(String(metadata.id)))
    .map(toEntry)
  const degradedCount =
    documentProjection.degradedCount +
    blockedByProjections.filter((projection) => projection.degraded).length +
    relationProjections.filter((projection) => projection.degraded).length
  if (degradedCount > 0) {
    const diagnostics = yield* Diagnostics
    yield* diagnostics.warnAgent({
      code: IssueRelationMetadataDegradedWarningCode,
      message: `Issue relation metadata was degraded for ${degradedCount} relation(s); unresolved titles, identifiers, or teamspace names use backend IDs.`
    })
  }
  const result = {
    blockedBy: blockedByProjections.map((projection) => projection.entry),
    blocks,
    relations: relationProjections.map((projection) => projection.entry),
    documents: documentProjection.entries
  }
  if (limit === undefined) return result
  return {
    blockedBy: { ...contextGroup(result.blockedBy, limit), hasMore: blockedByAll.length > limit },
    blocks: contextGroup(result.blocks, limit),
    relations: { ...contextGroup(result.relations, limit), hasMore: allRelations.issueRelations.length > limit },
    documents: { ...contextGroup(result.documents, limit), hasMore: allRelations.documentRelations.length > limit }
  }
})

export const readBoundedIssueRelations = Effect.fn("readBoundedIssueRelations")(function* (
  client: HulyClientOperations,
  issue: HulyIssue,
  limit: ContextLimit
): Effect.fn.Return<ContextRelations, RelationError, Diagnostics> {
  return yield* readRelations(client, issue, limit).pipe(
    Effect.flatMap((result) =>
      Schema.decodeUnknownEffect(ContextRelationsSchema)(result).pipe(
        Effect.mapError(
          (cause) => new HulyDataInvalidError({ operation: "getIssueContext", entity: "relations", cause })
        )
      )
    )
  )
})

const INVERSE_CANDIDATE_BOUND = 200
const readInverseBlocks = Effect.fn("readInverseBlocks")(function* (
  client: HulyClientOperations,
  issue: HulyIssue,
  issueId: IssueId,
  limit?: ContextLimit
): Effect.fn.Return<Array<RelationEntry>, HulyClientError | HulyModelMetadataError | IssueContextIncompleteError> {
  const candidates = yield* client.findAll<HulyIssue>(
    tracker.class.Issue,
    hulyQuery<HulyIssue>({ blockedBy: makeRelatedDoc(issue) }),
    limit === undefined ? undefined : { limit: INVERSE_CANDIDATE_BOUND + 1, sort: { _id: SortingOrder.Ascending } }
  )
  const inspected = limit === undefined ? candidates : candidates.slice(0, INVERSE_CANDIDATE_BOUND)
  const eligible = inspected.filter(
    (candidate) => String(candidate._id) !== issueId && hasRelationById(candidate.blockedBy, issueId)
  )
  if (limit !== undefined && candidates.length > INVERSE_CANDIDATE_BOUND && eligible.length <= limit)
    return yield* new IssueContextIncompleteError({ issueId, candidateLimit: Count.make(INVERSE_CANDIDATE_BOUND) })
  const selected = limit === undefined ? eligible : eligible.slice(0, limit + 1)
  return yield* Effect.forEach(selected, (candidate) =>
    Effect.map(parseHulyIssueRelationMetadata(candidate), (metadata) => ({
      identifier: metadata.identifier,
      _id: metadata.id,
      _class: metadata.class
    }))
  )
})
