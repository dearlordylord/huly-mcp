import { describe, it } from "@effect/vitest"
import type { Attachment as HulyAttachment } from "@hcengineering/attachment"
import type { AccountUuid, Blob, Class, Doc, FindResult, PersonId, Ref, Space } from "@hcengineering/core"
import { toFindResult } from "@hcengineering/core"
import { Effect } from "effect"
import { expect } from "vitest"

import type { HulyClientOperations } from "../../../src/huly/client.js"
import { attachment } from "../../../src/huly/huly-plugins.js"
import { testMarkupUrlConfig } from "../../../src/huly/operations/markup.js"
import type { HulyStorageOperations } from "../../../src/huly/storage.js"
import { testWorkbenchUrlConfig } from "../../../src/huly/url-builders.js"
import { attachmentTools } from "../../../src/mcp/tools/attachments.js"

describe("attachment tools", () => {
  it("registers saved attachment and drawing tools", () => {
    const names = new Set(attachmentTools.map(tool => tool.name))
    const expected = [
      "save_attachment",
      "unsave_attachment",
      "list_saved_attachments",
      "list_drawings",
      "get_drawing",
      "create_drawing",
      "update_drawing",
      "delete_drawing",
      "read_attachment_content"
    ]

    for (const name of expected) {
      expect(names.has(name), name).toBe(true)
    }
  })
})

describe("read_attachment_content handler", () => {
  const pngBytes = Buffer.from("fake-image")

  const imageAttachment: HulyAttachment = {
    _id: "att-img" as Ref<HulyAttachment>,
    _class: attachment.class.Attachment,
    space: "space-1" as Ref<Space>,
    attachedTo: "msg-1" as Ref<Doc>,
    attachedToClass: "chunter:class:ChatMessage" as Ref<Class<Doc>>,
    collection: "attachments",
    name: "shot.png",
    file: "blob-img" as Ref<Blob>,
    type: "image/png",
    size: pngBytes.length,
    lastModified: 0,
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0
  }

  const hulyClient: HulyClientOperations = {
    getAccountUuid: () => "00000000-0000-4000-8000-000000000000" as AccountUuid,
    getPrimarySocialId: () => "test-primary-social-id" as PersonId,
    markupUrlConfig: testMarkupUrlConfig,
    workbenchUrlConfig: testWorkbenchUrlConfig,
    findAll: () => Effect.succeed(toFindResult([])) as Effect.Effect<FindResult<never>>,
    findAllInModel: () => Effect.succeed(toFindResult([])) as Effect.Effect<FindResult<never>>,
    // eslint-disable-next-line no-restricted-syntax -- stub returns the fixture for any queried class in this focused handler test
    findOne: (<T extends Doc>() => Effect.succeed(imageAttachment as unknown as T)) as HulyClientOperations["findOne"],
    createDoc: () => Effect.die(new Error("not implemented")),
    updateDoc: () => Effect.die(new Error("not implemented")),
    addCollection: () => Effect.die(new Error("not implemented")),
    removeDoc: () => Effect.die(new Error("not implemented")),
    uploadMarkup: () => Effect.die(new Error("not implemented")),
    fetchMarkup: () => Effect.succeed(""),
    updateMarkup: () => Effect.die(new Error("not implemented")),
    updateMixin: () => Effect.die(new Error("not implemented")),
    createMixin: () => Effect.die(new Error("not implemented")),
    searchFulltext: () => Effect.die(new Error("not implemented"))
  }

  const storageClient: HulyStorageOperations = {
    uploadFile: () => Effect.die(new Error("not implemented")),
    getFileUrl: (blobId: string) => `https://test.huly.io/files?file=${blobId}`,
    downloadFile: () => Effect.succeed(pngBytes)
  }

  it.effect("returns the image as MCP image content with metadata-only structured result", () =>
    Effect.gen(function*() {
      const tool = attachmentTools.find((candidate) => candidate.name === "read_attachment_content")
      expect(tool).toBeDefined()
      if (tool === undefined) return

      const response = yield* Effect.promise(() => tool.handler({ attachmentId: "att-img" }, hulyClient, storageClient))

      expect(response.isError).not.toBe(true)
      expect(response.structuredContent?.result).toEqual({
        attachmentId: "att-img",
        name: "shot.png",
        type: "image/png",
        size: pngBytes.length
      })
      expect(response.isError !== true && response.imageContent).toEqual({
        type: "image",
        data: pngBytes.toString("base64"),
        mimeType: "image/png"
      })
    }))
})
