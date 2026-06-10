import {
  getDocumentSnapshotParamsJsonSchema,
  listDocumentSnapshotsParamsJsonSchema,
  parseGetDocumentSnapshotParams,
  parseListDocumentSnapshotsParams
} from "../../domain/schemas/document-snapshots.js"
import { getDocumentSnapshot, listDocumentSnapshots } from "../../huly/operations/document-snapshots.js"
import { createToolHandler, type RegisteredTool } from "./registry.js"

const CATEGORY = "documents" as const

export const documentSnapshotTools: ReadonlyArray<RegisteredTool> = [
  {
    name: "list_document_snapshots",
    description:
      "List history snapshots for one Huly document. Resolve the document by teamspace plus document title or ID. Returns snapshotId, documentId, teamspaceId, title, parentDocumentId, and timestamps; markdown content is intentionally omitted. Use get_document_snapshot with snapshotId when reading content.",
    category: CATEGORY,
    inputSchema: listDocumentSnapshotsParamsJsonSchema,
    handler: createToolHandler(
      "list_document_snapshots",
      parseListDocumentSnapshotsParams,
      listDocumentSnapshots
    )
  },
  {
    name: "get_document_snapshot",
    description:
      "Get one Huly document snapshot and return markdown content. Resolve the document by teamspace plus document title or ID; resolve the snapshot by snapshotId, exact snapshot title, or exact createdOn timestamp. Prefer snapshotId from list_document_snapshots when titles or dates may collide. Restore is out of scope.",
    category: CATEGORY,
    inputSchema: getDocumentSnapshotParamsJsonSchema,
    handler: createToolHandler(
      "get_document_snapshot",
      parseGetDocumentSnapshotParams,
      getDocumentSnapshot
    )
  }
]
