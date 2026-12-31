import { describe, it } from "@effect/vitest"
import { Effect, Result } from "effect"
import { expect } from "vitest"
import { renderOperationResult } from "../../../packages/huly-cli/src/render.js"
import { parseGetIssueContextParams } from "../../../src/domain/schemas/issue-context.js"
import { parseGetIssueParams, parseListIssuesParams } from "../../../src/domain/schemas/issues.js"
import { getIssueContext } from "../../../src/huly/operations/issue-context.js"
import { getIssue, listIssues } from "../../../src/huly/operations/issues.js"
import { assertExists } from "../../../src/utils/assertions.js"
import { corePersonId } from "../../helpers/huly-sdk.js"
import { contextDocuments, contextFixture } from "../../helpers/issue-context-fixture.js"

const context = (params: object = {}) =>
  parseGetIssueContextParams({ project: "CTX", identifier: "CTX-1", ...params }).pipe(Effect.flatMap(getIssueContext))

describe("issue context boundary integrity", () => {
  it.effect("rejects malformed persisted discussion rather than returning partial context", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const messages = docs.filter((doc) => doc._class === "chunter:class:ChatMessage" && doc.attachedTo === root._id)
      expect(messages.length).toBeGreaterThan(0)
      for (const message of messages) message.modifiedBy = corePersonId("")
      const outcome = yield* context().pipe(Effect.provide(contextFixture(docs).layer), Effect.result)
      expect(Result.isFailure(outcome)).toBe(true)
      if (Result.isFailure(outcome))
        expect(outcome.failure).toMatchObject({
          _tag: "HulyDataInvalidError",
          operation: "getIssueContext",
          entity: "comment"
        })
    })
  )

  it.effect("rejects malformed persisted child rows rather than dropping their fields", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const child = assertExists(
        docs.find((doc) => doc._class === "tracker:class:Issue" && doc.attachedTo === root._id)
      )
      child.title = 42
      const outcome = yield* context().pipe(Effect.provide(contextFixture(docs).layer), Effect.result)
      expect(Result.isFailure(outcome)).toBe(true)
      if (Result.isFailure(outcome))
        expect(outcome.failure).toMatchObject({
          _tag: "HulyDataInvalidError",
          operation: "getIssueContext",
          entity: "children"
        })
    })
  )

  it.effect("keeps malformed issue data in the typed failure channel for both list views and detail", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      root.title = 42
      const fixture = contextFixture(docs)
      for (const view of ["summary", "compact"] as const) {
        const outcome = yield* parseListIssuesParams({ project: "CTX", view }).pipe(
          Effect.flatMap(listIssues),
          Effect.provide(fixture.layer),
          Effect.result
        )
        expect(Result.isFailure(outcome)).toBe(true)
        if (Result.isFailure(outcome))
          expect(outcome.failure).toMatchObject({
            _tag: "HulyDataInvalidError",
            operation: "listIssues",
            entity: "issue"
          })
      }
      const detail = yield* parseGetIssueParams({ project: "CTX", identifier: "CTX-1" }).pipe(
        Effect.flatMap(getIssue),
        Effect.provide(fixture.layer),
        Effect.result
      )
      expect(Result.isFailure(detail)).toBe(true)
      if (Result.isFailure(detail))
        expect(detail.failure).toMatchObject({ _tag: "HulyDataInvalidError", operation: "getIssue", entity: "issue" })
    })
  )

  it.effect("omits missing priority from compact rows without removing the issue", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      delete root.priority
      const rows = yield* parseListIssuesParams({ project: "CTX", view: "compact" }).pipe(
        Effect.flatMap(listIssues),
        Effect.provide(contextFixture(docs).layer)
      )
      const row = assertExists(rows.find((item) => item.issueId === String(root._id)))
      expect(row.identifier).toBe("CTX-1")
      expect(Object.hasOwn(row, "priority")).toBe(false)
    })
  )

  it.effect("selects across timestamp ties before displaying the bounded discussion chronologically", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const messages = docs.filter((doc) => doc._class === "chunter:class:ChatMessage" && doc.attachedTo === root._id)
      const oldest = messages.filter((_, index) => index % 3 === 0)
      const middle = messages.filter((_, index) => index % 3 === 1)
      const newest = messages.filter((_, index) => index % 3 === 2)
      expect([oldest.length, middle.length, newest.length]).toEqual([5, 5, 5])
      for (const group of [
        { createdOn: 1000, messages: oldest },
        { createdOn: 2000, messages: middle },
        { createdOn: 3000, messages: newest }
      ])
        for (const message of group.messages) message.createdOn = group.createdOn
      const result = yield* context({ commentLimit: 7 }).pipe(Effect.provide(contextFixture(docs).layer))
      expect(result.comments.items.map((item) => item.id)).toEqual(
        [...middle.slice(0, 2), ...newest].map((message) => message._id)
      )
      expect(result.comments).toMatchObject({ limit: 7, hasMore: true })
    })
  )

  it.effect("preserves discussion without optional creation timestamps in stable ID order", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const messages = docs.filter((doc) => doc._class === "chunter:class:ChatMessage" && doc.attachedTo === root._id)
      for (const message of messages) delete message.createdOn
      const result = yield* context({ commentLimit: 50 }).pipe(Effect.provide(contextFixture(docs).layer))
      expect(result.comments.items.map((item) => item.id)).toEqual(messages.map((message) => message._id).sort())
      expect(result.comments.items.every((item) => item.createdOn === undefined)).toBe(true)
      expect(result.comments.hasMore).toBe(false)
    })
  )

  it.effect("renders genuinely empty context sections as complete with their independent default limits", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      root.blockedBy = []
      root.relations = []
      const fixture = contextFixture(
        docs.filter(
          (doc) =>
            doc._class !== "chunter:class:ChatMessage" && (doc._class !== "tracker:class:Issue" || doc._id === root._id)
        )
      )
      const result = yield* context().pipe(Effect.provide(fixture.layer))
      const human = renderOperationResult({ result, warnings: fixture.warnings }, { json: false, yes: false })
      expect(human).toContain("Comments (0 shown, limit 10, complete)\nNo results.")
      for (const section of ["Children", "Blocked by", "Blocks", "Related issues", "Documents"])
        expect(human).toContain(`${section} (0 shown, limit 20, complete)\nNo results.`)
    })
  )
})
