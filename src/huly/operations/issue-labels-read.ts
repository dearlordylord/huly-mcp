import type { Doc, Ref } from "@hcengineering/core"
import type { TagReference } from "@hcengineering/tags"
import type { Issue as HulyIssue } from "@hcengineering/tracker"
import { Effect, Result, Schema } from "effect"

import type { Label } from "../../domain/schemas/issues.js"
import { ColorCode, IssueId, NonEmptyString, TagReferenceId } from "../../domain/schemas/shared.js"
import { IssueLabelMetadataDegradedWarningCode } from "../../domain/schemas/tool-warnings.js"
import type { HulyClient, HulyClientError } from "../client.js"
import { Diagnostics } from "../diagnostics.js"
import { core, tags, tracker } from "../huly-plugins.js"
import { hulyQuery, type StrictDocumentQuery } from "./query-helpers.js"
import { toRef } from "./sdk-boundary.js"

const IssueLabelAttachmentBoundarySchema = Schema.Struct({
  _id: TagReferenceId,
  attachedTo: IssueId,
  title: Schema.optional(Schema.Unknown),
  color: Schema.optional(Schema.Unknown)
}).annotate({
  title: "IssueLabelAttachmentBoundary",
  description:
    "Partial Huly TagReference fields used to project issue labels. Missing or malformed presentation fields are handled by stable projection rules."
})

type IssueLabelAttachmentBoundary = Schema.Schema.Type<typeof IssueLabelAttachmentBoundarySchema>

const NormalizedLabelTitle = NonEmptyString.pipe(Schema.brand("NormalizedLabelTitle"))
type NormalizedLabelTitle = Schema.Schema.Type<typeof NormalizedLabelTitle>

type IssueLabelDegradationReason = "malformed_attachment" | "missing_or_malformed_title" | "invalid_color"

interface IssueLabelCandidate {
  readonly referenceId: TagReferenceId
  readonly issueId: IssueId
  readonly title: NonEmptyString
  readonly normalizedTitle: NormalizedLabelTitle
  readonly color?: ColorCode
}

interface IssueLabelIndex {
  readonly byIssueId: ReadonlyMap<IssueId, ReadonlyArray<Label>>
  readonly degradationReasons: ReadonlyArray<IssueLabelDegradationReason>
}

type IssueLabelCandidateProjection =
  | { readonly _tag: "Success"; readonly candidate: IssueLabelCandidate }
  | {
      readonly _tag: "DegradedSuccess"
      readonly candidate: IssueLabelCandidate
      readonly degradationReason: "invalid_color"
    }
  | { readonly _tag: "Rejected"; readonly degradationReason: "malformed_attachment" | "missing_or_malformed_title" }

const decodeAttachment = Schema.decodeUnknownResult(IssueLabelAttachmentBoundarySchema)
const decodeTitle = Schema.decodeUnknownResult(NonEmptyString)
const decodeColor = Schema.decodeUnknownResult(ColorCode)
const toDocRef = (id: Ref<HulyIssue>): Ref<Doc> => toRef(IssueId.make(id))
const toIssueRef: (id: IssueId) => Ref<HulyIssue> = toRef

const normalizeLabelTitle = (title: NonEmptyString): NormalizedLabelTitle =>
  NormalizedLabelTitle.make(title.toLowerCase())
const COLOR_SORT_WIDTH = 2

const compareStrings = (left: string, right: string): number => Number(left > right) - Number(left < right)

const candidateSortKey = (candidate: IssueLabelCandidate): string =>
  [
    candidate.normalizedTitle,
    candidate.color === undefined ? "1" : "0",
    candidate.title,
    String(candidate.color).padStart(COLOR_SORT_WIDTH, "0"),
    candidate.referenceId
  ].join("\0")

const compareCandidates = (left: IssueLabelCandidate, right: IssueLabelCandidate): number =>
  compareStrings(candidateSortKey(left), candidateSortKey(right))

const toCandidate = (input: unknown): IssueLabelCandidateProjection => {
  const attachment = decodeAttachment(input)
  if (Result.isFailure(attachment)) {
    return { _tag: "Rejected", degradationReason: "malformed_attachment" }
  }

  const title = decodeTitle(attachment.success.title)
  if (Result.isFailure(title)) {
    return { _tag: "Rejected", degradationReason: "missing_or_malformed_title" }
  }

  const colorInput = attachment.success.color
  const color = colorInput === undefined ? undefined : decodeColor(colorInput)
  const candidate: IssueLabelCandidate = {
    referenceId: attachment.success._id,
    issueId: attachment.success.attachedTo,
    title: title.success,
    normalizedTitle: normalizeLabelTitle(title.success),
    ...(color !== undefined && Result.isSuccess(color) ? { color: color.success } : {})
  }
  return color !== undefined && Result.isFailure(color)
    ? { _tag: "DegradedSuccess", candidate, degradationReason: "invalid_color" }
    : { _tag: "Success", candidate }
}

const projectionCandidate = (projection: IssueLabelCandidateProjection): ReadonlyArray<IssueLabelCandidate> =>
  projection._tag === "Rejected" ? [] : [projection.candidate]

const projectionDegradationReason = (
  projection: IssueLabelCandidateProjection
): ReadonlyArray<IssueLabelDegradationReason> => {
  switch (projection._tag) {
    case "Success":
      return []
    case "DegradedSuccess":
    case "Rejected":
      return [projection.degradationReason]
  }
}

const projectCandidateGroup = (candidates: ReadonlyArray<IssueLabelCandidate>): ReadonlyArray<Label> => {
  const sorted = [...candidates].sort(compareCandidates)
  return sorted
    .filter(
      (candidate, index) => sorted.findIndex((other) => other.normalizedTitle === candidate.normalizedTitle) === index
    )
    .map((candidate) => ({
      title: candidate.title,
      ...(candidate.color === undefined ? {} : { color: candidate.color })
    }))
}

const buildIssueLabelIndex = (
  attachments: ReadonlyArray<IssueLabelAttachmentBoundary | TagReference>
): IssueLabelIndex => {
  const projections = attachments.map(toCandidate)
  const candidates = projections.flatMap(projectionCandidate)
  const issueIds = [...new Set(candidates.map((candidate) => candidate.issueId))]
  return {
    byIssueId: new Map(
      issueIds.map((issueId) => [
        issueId,
        projectCandidateGroup(candidates.filter((candidate) => candidate.issueId === issueId))
      ])
    ),
    degradationReasons: projections.flatMap(projectionDegradationReason)
  }
}

const countReason = (
  reasons: ReadonlyArray<IssueLabelDegradationReason>,
  reason: IssueLabelDegradationReason
): number => reasons.filter((candidate) => candidate === reason).length

const degradationMessage = (reasons: ReadonlyArray<IssueLabelDegradationReason>): string => {
  const malformedAttachments = countReason(reasons, "malformed_attachment")
  const malformedTitles = countReason(reasons, "missing_or_malformed_title")
  const invalidColors = countReason(reasons, "invalid_color")
  return (
    `Issue label summaries omitted or partially projected malformed Huly metadata: ` +
    `${malformedAttachments} malformed attachment(s), ` +
    `${malformedTitles} missing or malformed title(s), and ` +
    `${invalidColors} invalid color(s). ` +
    `Duplicate case-insensitive titles prefer a reference with a valid color.`
  )
}

export const labelsForIssue = (index: IssueLabelIndex, issueId: Ref<HulyIssue>): ReadonlyArray<Label> =>
  index.byIssueId.get(IssueId.make(issueId)) ?? []

export const issueIdsMatchingLabel = (index: IssueLabelIndex, label: NonEmptyString): Array<Ref<HulyIssue>> => {
  const normalizedFilter = normalizeLabelTitle(label)
  return [...index.byIssueId]
    .filter(([, labels]) => labels.some((summary) => normalizeLabelTitle(summary.title) === normalizedFilter))
    .map(([issueId]) => toIssueRef(issueId))
    .sort(compareStrings)
}

export const loadIssueLabelIndex = (
  client: HulyClient["Service"],
  space: TagReference["space"],
  issueIds?: ReadonlyArray<Ref<HulyIssue>>
): Effect.Effect<IssueLabelIndex, HulyClientError, Diagnostics> =>
  Effect.gen(function* () {
    if (issueIds !== undefined && issueIds.length === 0) return buildIssueLabelIndex([])

    const diagnostics = yield* Diagnostics
    const baseQuery: StrictDocumentQuery<TagReference> = {
      space: { $in: [space, core.space.Workspace] },
      attachedToClass: tracker.class.Issue,
      collection: "labels"
    }
    const query: StrictDocumentQuery<TagReference> =
      issueIds === undefined ? baseQuery : { ...baseQuery, attachedTo: { $in: issueIds.map(toDocRef) } }

    const attachments = yield* client.findAll<TagReference>(tags.class.TagReference, hulyQuery(query))
    const index = buildIssueLabelIndex(attachments)
    if (index.degradationReasons.length > 0) {
      yield* diagnostics.warnAgent({
        code: IssueLabelMetadataDegradedWarningCode,
        message: degradationMessage(index.degradationReasons)
      })
    }
    return index
  })
