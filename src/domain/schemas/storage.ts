import { JSONSchema, Schema } from "effect"

import { MAX_FILE_SIZE_MB } from "../../huly/errors-files.js"
import { BlobId, MimeType, NonEmptyString } from "./shared.js"

const UploadFileParamsBase = Schema.Struct({
  filename: NonEmptyString.annotations({
    description: "Name of the file (e.g., 'screenshot.png')"
  }),
  contentType: MimeType.annotations({
    description: "MIME type of the file (e.g., 'image/png', 'application/pdf')"
  }),
  filePath: Schema.optional(Schema.String.annotations({
    description:
      "Filesystem path resolved ON THE MCP SERVER HOST (inside its container when Dockerized) — NOT on the client machine. For files local to the MCP client, use data or fileUrl instead."
  })),
  fileUrl: Schema.optional(Schema.String.annotations({
    description: "URL fetched by the MCP server (must be reachable from the server's network)"
  })),
  data: Schema.optional(Schema.String.annotations({
    description:
      `Base64-encoded file content (data: URLs accepted). Preferred for files on the MCP client machine; supports files up to the ${MAX_FILE_SIZE_MB}MB upload limit`
  }))
})

export const UploadFileParamsSchema = UploadFileParamsBase.pipe(
  Schema.filter((params) => {
    const hasSource = params.filePath || params.fileUrl || params.data
    return hasSource ? true : "Must provide filePath, fileUrl, or data"
  })
).annotations({
  title: "UploadFileParams",
  description:
    "Parameters for uploading a file. Provide ONE of: filePath (server-side path), fileUrl (URL fetched by the server), or data (base64 — use this for files on the client machine)"
})

export type UploadFileParams = Schema.Schema.Type<typeof UploadFileParamsSchema>
export const UploadFileResultSchema = Schema.Struct({
  blobId: BlobId,
  contentType: Schema.String,
  size: Schema.Number,
  url: Schema.String
})
export type UploadFileResult = Schema.Schema.Type<typeof UploadFileResultSchema>

export const uploadFileParamsJsonSchema = JSONSchema.make(UploadFileParamsSchema)

export const parseUploadFileParams = Schema.decodeUnknown(UploadFileParamsSchema)
