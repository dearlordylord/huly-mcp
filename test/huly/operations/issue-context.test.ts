import { HulyAuthError } from "../../../src/huly/errors.js"
import type { Doc } from "@hcengineering/core"
import { docRef, spaceRef } from "../../helpers/huly-sdk.js"
import { describe, it } from "@effect/vitest"
import { Effect, Result } from "effect"
import { expect } from "vitest"
import { parseGetIssueContextParams } from "../../../src/domain/schemas/issue-context.js"
import { getIssueContext } from "../../../src/huly/operations/issue-context.js"
import { getIssue, listIssues } from "../../../src/huly/operations/issues.js"
import { listComments } from "../../../src/huly/operations/comments.js"
import { listIssueRelations } from "../../../src/huly/operations/relations.js"
import { parseGetIssueParams, parseListIssuesParams } from "../../../src/domain/schemas/issues.js"
import { parseListCommentsParams } from "../../../src/domain/schemas/comments.js"
import { parseListIssueRelationsParams } from "../../../src/domain/schemas/relations.js"
import { contextDocuments, contextFixture } from "../../helpers/issue-context-fixture.js"
import { assertExists } from "../../../src/utils/assertions.js"

const context = (params: object = {}) =>
  parseGetIssueContextParams({ project: "CTX", identifier: "CTX-1", ...params }).pipe(Effect.flatMap(getIssueContext))
const provide = (fixture: ReturnType<typeof contextFixture>) => Effect.provide(fixture.layer)

describe("bounded issue working context", () => {
  it.effect("matches equivalent standalone details, children, discussion and both relation directions", () =>
    Effect.gen(function* () {
      const fixture = contextFixture()
      const result = yield* context({ commentLimit: 50 }).pipe(provide(fixture))
      const detail = yield* parseGetIssueParams({ project: "CTX", identifier: "CTX-1" }).pipe(
        Effect.flatMap(getIssue),
        provide(fixture)
      )
      const comments = yield* parseListCommentsParams({ project: "CTX", issueIdentifier: "CTX-1", limit: 50 }).pipe(
        Effect.flatMap(listComments),
        provide(fixture)
      )
      const children = yield* parseListIssuesParams({ project: "CTX", parentIssue: "CTX-1", view: "compact" }).pipe(
        Effect.flatMap(listIssues),
        provide(fixture)
      )
      const relations = yield* parseListIssueRelationsParams({ project: "CTX", issueIdentifier: "CTX-1" }).pipe(
        Effect.flatMap(listIssueRelations),
        provide(fixture)
      )
      expect(result.issue).toEqual(detail)
      expect(result.comments.items).toEqual(comments)
      expect(result.children.items).toEqual(children)
      for (const key of ["blockedBy", "blocks", "relations", "documents"] as const)
        expect(result.relations[key].items).toEqual(relations[key])
      expect(result.relations.blocks.items.length).toBeGreaterThan(0)
      expect(result.relations.documents.items.length).toBeGreaterThan(0)
    })
  )

  it.effect("selects newest discussion, displays it chronologically, and detects independent overflow", () =>
    Effect.gen(function* () {
      const fixture = contextFixture()
      const result = yield* context({ commentLimit: 2, childLimit: 1, relationLimit: 1 }).pipe(provide(fixture))
      const all = yield* context({ commentLimit: 50, childLimit: 50, relationLimit: 50 }).pipe(provide(fixture))
      expect(result.comments.items).toEqual(all.comments.items.slice(-2))
      expect(result.comments.hasMore).toBe(true)
      expect(result.children.hasMore).toBe(true)
      expect(result.comments.limit).toBe(2)
      expect(result.children.limit).toBe(1)
      expect(result.relations.blockedBy.limit).toBe(1)
      const selection = fixture.reads.find((read) => read.classRef === "chunter:class:ChatMessage")
      expect(selection?.options).toEqual({ limit: 3, sort: { createdOn: -1, _id: 1 } })
      const inverse = fixture.reads.find((read) => JSON.stringify(read.query).includes("blockedBy"))
      expect(inverse?.options).toEqual({ limit: 201, sort: { _id: 1 } })
      expect(inverse?.query).toEqual({ blockedBy: { _id: result.issue.issueId, _class: "tracker:class:Issue" } })
    })
  )

  it.effect("returns empty and exact-limit groups without false overflow", () =>
    Effect.gen(function* () {
      const docs = contextDocuments().filter((doc) => doc._class !== "chunter:class:ChatMessage")
      const fixture = contextFixture(docs)
      const first = yield* context({ childLimit: 50 }).pipe(provide(fixture))
      expect(first.comments).toEqual({ items: [], limit: 10, hasMore: false })
      const exact = yield* context({ childLimit: first.children.items.length }).pipe(provide(fixture))
      expect(exact.children.hasMore).toBe(false)
    })
  )

  it.effect("uses actual moved stable ID and project for all sections", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const issue = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const originalId = issue._id
      const target = assertExists(docs.find((doc) => doc.identifier === "BENCH"))
      issue.space = spaceRef(target._id)
      issue.identifier = "BENCH-999"
      const fixture = contextFixture(docs)
      const result = yield* context({ identifier: originalId }).pipe(provide(fixture))
      expect(result.issue.project).toBe("BENCH")
      expect(result.issue.issueId).toBe(originalId)
      const childRead = fixture.reads.find(
        (read) =>
          JSON.stringify(read.query).includes(`"attachedTo":"${originalId}"`) && read.classRef === "tracker:class:Issue"
      )
      expect(childRead?.query).toEqual({ space: target._id, attachedTo: originalId })
    })
  )

  it.effect("preserves failures instead of returning successful empty sections", () =>
    Effect.gen(function* () {
      const fixture = contextFixture(undefined, "chunter:class:ChatMessage")
      const result = yield* context().pipe(provide(fixture), Effect.result)
      expect(Result.isFailure(result)).toBe(true)
      if (Result.isFailure(result)) expect(result.failure).toEqual(fixture.failure)
      const unavailable = yield* context({ identifier: "missing-stable-id" }).pipe(
        provide(contextFixture()),
        Effect.result
      )
      expect(Result.isFailure(unavailable)).toBe(true)
    })
  )

  it.effect("rejects limits outside 1–50 before I/O", () =>
    Effect.gen(function* () {
      for (const limit of [0, 51, 1.5]) {
        const result = yield* context({ commentLimit: limit }).pipe(provide(contextFixture()), Effect.result)
        expect(Result.isFailure(result)).toBe(true)
      }
    })
  )
  it.effect("orders equal timestamps by stable ID and preserves full large bodies", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const messages = docs.filter((doc) => doc._class === "chunter:class:ChatMessage")
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const template = assertExists(messages[0])
      const large = "full context body ".repeat(2000)
      const equal = ["tie-z", "tie-a", "tie-m"].map((id) => ({
        ...template,
        _id: docRef<Doc & Record<string, unknown>>(id),
        attachedTo: root._id,
        createdOn: 9999999999999,
        message: JSON.stringify({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: large }] }]
        })
      }))
      const fixture = contextFixture([...docs.filter((doc) => doc._class !== "chunter:class:ChatMessage"), ...equal])
      const result = yield* context({ commentLimit: 2 }).pipe(provide(fixture))
      expect(result.comments.items.map((item) => item.id)).toEqual(["tie-a", "tie-m"])
      expect(result.comments.items[0]?.body).toContain(large.trim())
      expect(result.comments.hasMore).toBe(true)
    })
  )

  it.effect("caps stored references before batched hydration and bounds degradation warnings", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      root.blockedBy = Array.from({ length: 1000 }, (_, index) => ({
        _id: `missing-${index}`,
        _class: "tracker:class:Issue"
      }))
      root.relations = Array.from({ length: 1000 }, (_, index) => ({
        _id: `document-${index}`,
        _class: "document:class:Document"
      }))
      const fixture = contextFixture(docs)
      const result = yield* context({ relationLimit: 2 }).pipe(provide(fixture))
      expect(result.relations.blockedBy.items.map((item) => item._id)).toEqual(["missing-0", "missing-1"])
      expect(result.relations.blockedBy.hasMore).toBe(true)
      expect(result.relations.documents.items.map((item) => item._id)).toEqual(["document-0", "document-1"])
      expect(result.relations.documents.hasMore).toBe(true)
      const relationWarnings = fixture.warnings.filter((warning) => warning.code === "issue_relation_metadata_degraded")
      expect(relationWarnings).toHaveLength(1)
      expect(fixture.reads.length).toBeLessThan(25)
      for (const read of fixture.reads) {
        const query = JSON.stringify(read.query)
        expect(query).not.toContain("missing-2")
        expect(query).not.toContain("document-2")
      }
    })
  )

  it.effect("filters invalid inverse candidates before overflow and fails when 200 cannot prove completeness", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const invalid = Array.from({ length: 205 }, (_, index) => ({
        ...root,
        _id: docRef<Doc & Record<string, unknown>>(`000-${String(index).padStart(3, "0")}`),
        identifier: `CTX-${1000 + index}`,
        blockedBy: []
      }))
      const fixture = contextFixture([...invalid, ...docs], undefined, true)
      const incomplete = yield* context({ relationLimit: 1 }).pipe(provide(fixture), Effect.result)
      expect(Result.isFailure(incomplete)).toBe(true)
      if (Result.isFailure(incomplete)) {
        expect(incomplete.failure).toMatchObject({ _tag: "IssueContextIncompleteError", candidateLimit: 200 })
        expect(incomplete.failure.message).toContain("No partial context was returned")
      }
      const valid = ["000-002", "000-003"].map((id) => ({
        ...root,
        _id: docRef<Doc & Record<string, unknown>>(id),
        identifier: `CTX-${id === "000-002" ? 2002 : 2003}`,
        blockedBy: [{ _id: root._id, _class: root._class }]
      }))
      const eligible = contextFixture(
        [...invalid.filter((doc) => !valid.some((item) => item._id === doc._id)), ...valid, ...docs],
        undefined,
        true
      )
      const result = yield* context({ relationLimit: 1 }).pipe(provide(eligible))
      expect(result.relations.blocks.items.map((item) => item._id)).toEqual(["000-002"])
      expect(result.relations.blocks.hasMore).toBe(true)
    })
  )

  it.effect("orders child timestamp ties by stable ID", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const children = docs.filter((doc) => doc.attachedTo === root._id && doc._class === "tracker:class:Issue")
      for (const child of children) child.modifiedOn = 123
      const result = yield* context().pipe(provide(contextFixture(docs)))
      expect(result.children.items.map((item) => item.issueId)).toEqual(children.map((child) => child._id).sort())
    })
  )

  it.effect("preserves an authorization failure from a section read", () =>
    Effect.gen(function* () {
      const failure = new HulyAuthError({ message: "Caller cannot read discussion" })
      const fixture = contextFixture(undefined, "chunter:class:ChatMessage", false, failure)
      const result = yield* context().pipe(provide(fixture), Effect.result)
      expect(Result.isFailure(result)).toBe(true)
      if (Result.isFailure(result)) expect(result.failure).toEqual(failure)
    })
  )

  it.effect("uses get_issue precedence for an ambiguous identifier and stable ID locator", () =>
    Effect.gen(function* () {
      const docs = contextDocuments()
      const root = assertExists(docs.find((doc) => doc.identifier === "CTX-1"))
      const collision = { ...root, identifier: "CTX-999", _id: docRef<Doc & Record<string, unknown>>("CTX-1") }
      const fixture = contextFixture([...docs, collision])
      const result = yield* context().pipe(provide(fixture))
      const detail = yield* parseGetIssueParams({ project: "CTX", identifier: "CTX-1" }).pipe(
        Effect.flatMap(getIssue),
        provide(fixture)
      )
      expect(result.issue).toEqual(detail)
      expect(result.issue.issueId).toBe(root._id)
    })
  )
})
