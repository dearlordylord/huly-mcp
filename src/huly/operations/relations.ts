import type { Doc, DocumentUpdate, RelatedDocument } from "@hcengineering/core"
import type { Issue as HulyIssue, Project as HulyProject } from "@hcengineering/tracker"
import { Effect } from "effect"
import type {
  AddIssueRelationParams,
  AddIssueRelationResult,
  RemoveIssueRelationParams,
  RemoveIssueRelationResult
} from "../../domain/schemas/relations.js"
import type { HulyClient, HulyClientError, HulyClientOperations } from "../client.js"
import type { HulyModelMetadataError, IssueNotFoundError, ProjectNotFoundError } from "../errors.js"
import { tracker } from "../huly-plugins.js"
import { parseHulyIssueRelationMetadata } from "../model-metadata.js"
import { findIssueInProject, findProject, findProjectAndIssue, parseIssueIdentifier } from "./issues-shared.js"
import { hasRelationById, makeRelatedDocEntry } from "./relations-shared.js"
import { toRef } from "./sdk-boundary.js"
export { hasRelationById, makeRelatedDocEntry } from "./relations-shared.js"
type RelationError = HulyClientError | ProjectNotFoundError | IssueNotFoundError | HulyModelMetadataError

const resolveTargetIssue = (
  client: HulyClientOperations,
  sourceProject: HulyProject,
  targetIssueStr: string
): Effect.Effect<
  { issue: HulyIssue; project: HulyProject },
  ProjectNotFoundError | IssueNotFoundError | HulyClientError,
  HulyClient
> =>
  Effect.gen(function* () {
    const { fullIdentifier } = parseIssueIdentifier(targetIssueStr, sourceProject.identifier)
    const match = fullIdentifier.match(/^([A-Z]+)-\d+$/i)
    const prefix = match?.[1]?.toUpperCase() ?? null

    if (prefix !== null && prefix !== sourceProject.identifier.toUpperCase()) {
      const { client: c, project: targetProject } = yield* findProject(prefix)
      const issue = yield* findIssueInProject(c, targetProject, targetIssueStr)
      return { issue, project: targetProject }
    }

    const issue = yield* findIssueInProject(client, sourceProject, targetIssueStr)
    return { issue, project: sourceProject }
  })

const makeRelatedDoc = (issue: HulyIssue): RelatedDocument => makeRelatedDocEntry(issue._id, tracker.class.Issue)

export const addIssueRelation = (
  params: AddIssueRelationParams
): Effect.Effect<AddIssueRelationResult, RelationError, HulyClient> =>
  Effect.gen(function* () {
    const {
      client,
      issue: source,
      project
    } = yield* findProjectAndIssue({ project: params.project, identifier: params.issueIdentifier })
    const { issue: target, project: targetProject } = yield* resolveTargetIssue(client, project, params.targetIssue)
    const sourceMetadata = yield* parseHulyIssueRelationMetadata(source)
    const targetMetadata = yield* parseHulyIssueRelationMetadata(target)

    const result = {
      sourceIssue: sourceMetadata.identifier,
      targetIssue: targetMetadata.identifier,
      relationType: params.relationType
    }

    // DocumentUpdate<HulyIssue> cast needed on $push/$pull literals: TS cannot infer which arm
    // of the complex intersection type (Partial<Data<T>> & PushOptions<T> & ...) applies.
    /* eslint-disable no-restricted-syntax -- see above */
    switch (params.relationType) {
      case "blocks": {
        if (hasRelationById(target.blockedBy, source._id)) {
          return { ...result, added: false }
        }
        // "blocks": source blocks target. Huly stores this on the blocked issue's blockedBy array.
        yield* client.updateDoc(tracker.class.Issue, targetProject._id, target._id, {
          $push: { blockedBy: makeRelatedDoc(source) }
        } as DocumentUpdate<HulyIssue>)
        return { ...result, added: true }
      }
      case "is-blocked-by": {
        if (hasRelationById(source.blockedBy, target._id)) {
          return { ...result, added: false }
        }
        yield* client.updateDoc(tracker.class.Issue, project._id, source._id, {
          $push: { blockedBy: makeRelatedDoc(target) }
        } as DocumentUpdate<HulyIssue>)
        return { ...result, added: true }
      }
      case "relates-to": {
        if (hasRelationById(source.relations, target._id)) {
          return { ...result, added: false }
        }
        // Bidirectional: push to both sides. Partial failure accepted — matches Huly UI behavior.
        yield* client.updateDoc(tracker.class.Issue, project._id, source._id, {
          $push: { relations: makeRelatedDoc(target) }
        } as DocumentUpdate<HulyIssue>)
        yield* client.updateDoc(tracker.class.Issue, targetProject._id, target._id, {
          $push: { relations: makeRelatedDoc(source) }
        } as DocumentUpdate<HulyIssue>)
        return { ...result, added: true }
      }
    }
    /* eslint-enable no-restricted-syntax */
  })

export const removeIssueRelation = (
  params: RemoveIssueRelationParams
): Effect.Effect<RemoveIssueRelationResult, RelationError, HulyClient> =>
  Effect.gen(function* () {
    const {
      client,
      issue: source,
      project
    } = yield* findProjectAndIssue({ project: params.project, identifier: params.issueIdentifier })
    const { issue: target, project: targetProject } = yield* resolveTargetIssue(client, project, params.targetIssue)
    const sourceMetadata = yield* parseHulyIssueRelationMetadata(source)
    const targetMetadata = yield* parseHulyIssueRelationMetadata(target)

    const result = {
      sourceIssue: sourceMetadata.identifier,
      targetIssue: targetMetadata.identifier,
      relationType: params.relationType
    }

    /* eslint-disable no-restricted-syntax -- see above */
    switch (params.relationType) {
      case "blocks": {
        if (!hasRelationById(target.blockedBy, source._id)) {
          return { ...result, removed: false }
        }
        yield* client.updateDoc(tracker.class.Issue, targetProject._id, target._id, {
          $pull: { blockedBy: { _id: toRef<Doc>(source._id) } }
        } as DocumentUpdate<HulyIssue>)
        return { ...result, removed: true }
      }
      case "is-blocked-by": {
        if (!hasRelationById(source.blockedBy, target._id)) {
          return { ...result, removed: false }
        }
        yield* client.updateDoc(tracker.class.Issue, project._id, source._id, {
          $pull: { blockedBy: { _id: toRef<Doc>(target._id) } }
        } as DocumentUpdate<HulyIssue>)
        return { ...result, removed: true }
      }
      case "relates-to": {
        if (!hasRelationById(source.relations, target._id)) {
          return { ...result, removed: false }
        }
        // Bidirectional: pull from both sides. Partial failure accepted — matches Huly UI behavior.
        yield* client.updateDoc(tracker.class.Issue, project._id, source._id, {
          $pull: { relations: { _id: toRef<Doc>(target._id) } }
        } as DocumentUpdate<HulyIssue>)
        yield* client.updateDoc(tracker.class.Issue, targetProject._id, target._id, {
          $pull: { relations: { _id: toRef<Doc>(source._id) } }
        } as DocumentUpdate<HulyIssue>)
        return { ...result, removed: true }
      }
    }
    /* eslint-enable no-restricted-syntax */
  })

export { listIssueRelations } from "./relations-read.js"
