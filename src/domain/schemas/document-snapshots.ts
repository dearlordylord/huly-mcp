import { JSONSchema, Schema } from "effect"

import type { ListTotal } from "./shared.js"
import {
  DEFAULT_LIMIT,
  DocId,
  DocumentId,
  DocumentIdentifier,
  LimitParam,
  NonEmptyString,
  TeamspaceId,
  TeamspaceIdentifier,
  Timestamp
} from "./shared.js"

export const DocumentSnapshotId = DocId.pipe(Schema.brand("DocumentSnapshotId"))
export type DocumentSnapshotId = Schema.Schema.Type<typeof DocumentSnapshotId>

export const DocumentSnapshotIdentifier = NonEmptyString.pipe(Schema.brand("DocumentSnapshotIdentifier"))
export type DocumentSnapshotIdentifier = Schema.Schema.Type<typeof DocumentSnapshotIdentifier>

export const DocumentSnapshotTitle = NonEmptyString.pipe(Schema.brand("DocumentSnapshotTitle"))
export type DocumentSnapshotTitle = Schema.Schema.Type<typeof DocumentSnapshotTitle>

export const DocumentMarkdown = Schema.String.pipe(Schema.brand("DocumentMarkdown")).annotations({
  identifier: "DocumentMarkdown",
  title: "DocumentMarkdown",
  description: "Markdown document content. Empty string is valid for an empty Huly document body."
})
export type DocumentMarkdown = Schema.Schema.Type<typeof DocumentMarkdown>

export const ListDocumentSnapshotsParamsSchema = Schema.Struct({
  teamspace: TeamspaceIdentifier.annotations({
    description: "Document teamspace name or ID."
  }),
  document: DocumentIdentifier.annotations({
    description: "Document title or ID within the teamspace."
  }),
  limit: Schema.optional(
    LimitParam.annotations({
      description: `Maximum number of snapshots to return (default: ${DEFAULT_LIMIT}).`
    })
  )
}).annotations({
  title: "ListDocumentSnapshotsParams",
  description: "List history snapshots for one Huly document."
})
export type ListDocumentSnapshotsParams = Schema.Schema.Type<typeof ListDocumentSnapshotsParamsSchema>

export const GetDocumentSnapshotParamsSchema = Schema.Struct({
  teamspace: TeamspaceIdentifier.annotations({
    description: "Document teamspace name or ID."
  }),
  document: DocumentIdentifier.annotations({
    description: "Document title or ID within the teamspace."
  }),
  snapshot: DocumentSnapshotIdentifier.annotations({
    description:
      "Snapshot ID, exact snapshot title, or exact createdOn timestamp in milliseconds. Use list_document_snapshots first when unsure."
  })
}).annotations({
  title: "GetDocumentSnapshotParams",
  description: "Get one document snapshot and return its markdown content."
})
export type GetDocumentSnapshotParams = Schema.Schema.Type<typeof GetDocumentSnapshotParamsSchema>

export const DocumentSnapshotSummarySchema = Schema.Struct({
  snapshotId: DocumentSnapshotId,
  documentId: DocumentId,
  teamspaceId: TeamspaceId,
  title: DocumentSnapshotTitle,
  parentDocumentId: DocumentId,
  createdOn: Schema.optional(Timestamp),
  modifiedOn: Schema.optional(Timestamp)
}).annotations({
  title: "DocumentSnapshotSummary",
  description: "Document snapshot metadata without content."
})
export type DocumentSnapshotSummary = Schema.Schema.Type<typeof DocumentSnapshotSummarySchema>

export const DocumentSnapshotSchema = Schema.Struct({
  ...DocumentSnapshotSummarySchema.fields,
  markdown: Schema.optional(DocumentMarkdown)
}).annotations({
  title: "DocumentSnapshot",
  description: "Document snapshot metadata with markdown content."
})
export type DocumentSnapshot = Schema.Schema.Type<typeof DocumentSnapshotSchema>

export interface ListDocumentSnapshotsResult {
  readonly snapshots: ReadonlyArray<DocumentSnapshotSummary>
  readonly total: ListTotal
}

export type GetDocumentSnapshotResult = DocumentSnapshot

export const listDocumentSnapshotsParamsJsonSchema = JSONSchema.make(ListDocumentSnapshotsParamsSchema)
export const getDocumentSnapshotParamsJsonSchema = JSONSchema.make(GetDocumentSnapshotParamsSchema)

export const parseListDocumentSnapshotsParams = Schema.decodeUnknown(ListDocumentSnapshotsParamsSchema)
export const parseGetDocumentSnapshotParams = Schema.decodeUnknown(GetDocumentSnapshotParamsSchema)
