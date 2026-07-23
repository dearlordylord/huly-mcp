import type { Schema } from "effect"
import { JSONSchema } from "effect"

import { HULY_NATIVE_REFERENCE_MARKDOWN_INPUT } from "./document-native-references.js"
import { withExactlyOneRequired, withJsonSchemaPropertyDescriptions } from "./json-schema.js"
import { DEFAULT_LIMIT } from "./shared.js"

export const INVENTORY_MEDIA_FILE_SOURCE_FIELDS = ["filePath", "fileUrl", "data"] as const

export const inventoryMediaExactlyOneFileSourceMessage = `Provide exactly one of ${
  INVENTORY_MEDIA_FILE_SOURCE_FIELDS.join(", ")
}.`

const INVENTORY_MEDIA_FIELD_DESCRIPTIONS: Readonly<Partial<Record<string, string>>> = {
  product: "Inventory product ID or exact product name. Pass category when duplicate product names may exist.",
  category: "Optional category ID or exact category name used to disambiguate duplicate product names.",
  limit: `Maximum number of matching rows to return (default: ${DEFAULT_LIMIT}).`,
  attachmentId: "Product attachment ID. Must belong directly to the resolved inventory product.",
  photoId: "Product photo ID. Must belong directly to the resolved inventory product.",
  filename: "Name of the file to attach to the inventory product.",
  contentType: "MIME type of the file, such as image/png or application/pdf.",
  filePath:
    "Server-side filesystem path (resolved on the MCP server host, not the client). Mutually exclusive with fileUrl and data.",
  fileUrl: "Remote URL fetched by the MCP server. Mutually exclusive with filePath and data.",
  data:
    "Base64-encoded file data — use for files on the MCP client machine. Mutually exclusive with filePath and fileUrl.",
  description: "Optional media description. Use null on update to clear it.",
  pinned: "Whether the media item should be pinned.",
  commentId: "Product comment ID. Must belong directly to the resolved inventory product.",
  body: `Comment body in markdown. ${HULY_NATIVE_REFERENCE_MARKDOWN_INPUT}`
}

export const inventoryMediaJsonSchema = <A, I, R>(schema: Schema.Schema<A, I, R>): object =>
  withJsonSchemaPropertyDescriptions(JSONSchema.make(schema), INVENTORY_MEDIA_FIELD_DESCRIPTIONS)

export const withExactlyOneInventoryMediaFileSource = (schema: object): object =>
  withExactlyOneRequired(schema, INVENTORY_MEDIA_FILE_SOURCE_FIELDS)
