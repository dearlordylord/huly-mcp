import { readFile } from "node:fs/promises"
import { isDeepStrictEqual } from "node:util"
import { Effect, Schema } from "effect"
import { toFindResult } from "@hcengineering/core"

import { IssueSchema, IssueSummarySchema } from "../../src/domain/schemas/issues.js"
import { CommentSchema } from "../../src/domain/schemas/comments.js"
import { ListIssueRelationsResultSchema } from "../../src/domain/schemas/relations.js"
import { HulyClient } from "../../src/huly/client.js"
import { HulyDataInvalidError } from "../../src/huly/errors.js"

const JsonRecord = Schema.Record(Schema.String, Schema.Json)
const Timestamp = Schema.Int
const Reference = Schema.Struct({ _id: Schema.String, _class: Schema.String })
const document = (className, fields) =>
  Schema.StructWithRest(
    Schema.Struct({
      _id: Schema.String,
      _class: Schema.Literal(className),
      space: Schema.String,
      modifiedBy: Schema.String,
      modifiedOn: Timestamp,
      createdBy: Schema.String,
      createdOn: Timestamp,
      ...fields
    }),
    [JsonRecord]
  )
const Document = Schema.Union([
  document("tracker:class:Project", {
    identifier: Schema.String,
    name: Schema.String,
    sequence: Schema.Int,
    defaultIssueStatus: Schema.String,
    type: Schema.String,
    $lookup: Schema.Struct({
      type: Schema.Struct({ _id: Schema.String, statuses: Schema.Array(Schema.Struct({ _id: Schema.String })) })
    })
  }),
  document("core:class:Status", { name: Schema.String, category: Schema.String }),
  document("contact:class:Person", { name: Schema.String }),
  document("contact:class:SocialIdentity", { attachedTo: Schema.String, type: Schema.String, value: Schema.String }),
  document("tracker:class:Issue", {
    identifier: Schema.String,
    number: Schema.Int,
    title: Schema.String,
    status: Schema.String,
    priority: Schema.Int,
    assignee: Schema.NullOr(Schema.String),
    parents: Schema.Array(Schema.Struct({ parentId: Schema.String, identifier: Schema.String })),
    attachedTo: Schema.String,
    subIssues: Schema.Int,
    estimation: Schema.Number,
    milestone: Schema.optionalKey(Schema.String),
    description: Schema.optionalKey(Schema.String),
    blockedBy: Schema.optionalKey(Schema.Array(Reference)),
    relations: Schema.optionalKey(Schema.Array(Reference))
  }),
  document("tags:class:TagReference", {
    attachedTo: Schema.String,
    attachedToClass: Schema.String,
    collection: Schema.Literal("labels"),
    title: Schema.String,
    color: Schema.Int
  }),
  document("chunter:class:ChatMessage", {
    attachedTo: Schema.String,
    attachedToClass: Schema.String,
    message: Schema.String
  }),
  document("tracker:class:Milestone", { label: Schema.String }),
  document("document:class:Document", { title: Schema.String }),
  document("document:class:Teamspace", { name: Schema.String })
])
const Fixture = Schema.Struct({
  version: Schema.Literal(1),
  documents: Schema.Array(Document),
  markup: Schema.Record(Schema.String, Schema.String)
})
const QueryCase = Schema.Struct({ query: Schema.String, acceptable: Schema.Array(Schema.String) })
const Expectations = Schema.Struct({
  version: Schema.Literal(1),
  searches: Schema.Array(QueryCase),
  heldOut: Schema.Array(QueryCase),
  schemaTools: Schema.Array(Schema.String),
  openIds: Schema.Array(Schema.String),
  assignedOpenIds: Schema.Array(Schema.String),
  context: Schema.Struct({
    detail: IssueSchema,
    commentFacts: Schema.Array(CommentSchema),
    relationFacts: ListIssueRelationsResultSchema,
    issueId: Schema.String,
    identifier: Schema.String,
    title: Schema.String,
    commentIds: Schema.Array(Schema.String),
    boundedCommentIds: Schema.Array(Schema.String),
    childIds: Schema.Array(Schema.String),
    childFacts: Schema.Array(IssueSummarySchema),
    blockedBy: Schema.Array(Schema.String),
    blocks: Schema.Array(Schema.String),
    relations: Schema.Array(Schema.String),
    documents: Schema.Array(Schema.String),
    warningCodes: Schema.Array(Schema.String)
  }),
  summaryRows: Schema.Array(IssueSummarySchema)
})

export const loadFixture = async () => {
  const corpus = await readFile("test/fixtures/mcp-benchmark/corpus-v1.json", "utf8")
  const expected = await readFile("test/fixtures/mcp-benchmark/expectations-v1.json", "utf8")
  return {
    fixture: Schema.decodeUnknownSync(Schema.fromJsonString(Fixture))(corpus),
    expected: Schema.decodeUnknownSync(Schema.fromJsonString(Expectations))(expected),
    corpus,
    expectedSource: expected
  }
}

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const matchesValue = (value, condition) => {
  if (condition === null) return value === null || value === undefined
  if (typeof condition !== "object" || Array.isArray(condition)) return isDeepStrictEqual(value, condition)
  if ("$in" in condition) return condition.$in.some((item) => isDeepStrictEqual(value, item))
  if ("$ne" in condition) return !matchesValue(value, condition.$ne)
  if ("$like" in condition) return new RegExp(condition.$like.replaceAll("%", ".*"), "iu").test(String(value))
  if ("$regex" in condition) return new RegExp(condition.$regex, "iu").test(String(value))
  if (Object.keys(condition).some((key) => key.startsWith("$"))) throw new Error("Unsupported fixture query operator")
  return Array.isArray(value)
    ? value.some((item) => isDeepStrictEqual(item, condition))
    : isDeepStrictEqual(value, condition)
}

export const makeFixturePort = (fixture, { fail = false } = {}) => {
  const reads = []
  const select = (classRef, query, options = {}) => {
    const rows = fixture.documents.filter(
      (row) =>
        row._class === classRef && Object.entries(query).every(([key, condition]) => matchesValue(row[key], condition))
    )
    const ordered = [...rows].sort((a, b) => {
      for (const [field, direction] of Object.entries(options.sort ?? {})) {
        const result = compare(a[field], b[field]) * direction
        if (result !== 0) return result
      }
      return 0
    })
    return ordered
      .slice(0, options.limit)
      .map((row) =>
        options.lookup?.assignee === undefined
          ? row
          : {
              ...row,
              $lookup: {
                assignee: fixture.documents.find(
                  (person) => person._class === "contact:class:Person" && person._id === row.assignee
                )
              }
            }
      )
  }
  const read = (method, classRef, query, options) => {
    reads.push(Schema.decodeUnknownSync(JsonRecord)({ method, classRef, query, options: options ?? {} }))
    return fail
      ? Effect.fail(new HulyDataInvalidError({ operation: "benchmark-read", entity: "fixture failure" }))
      : Effect.sync(() => select(classRef, query, options))
  }
  return {
    reads,
    layer: HulyClient.testLayer({
      findAll: (classRef, query, options) => read("findAll", classRef, query, options).pipe(Effect.map(toFindResult)),
      findAllInModel: (classRef, query, options) =>
        read("findAllInModel", classRef, query, options).pipe(Effect.map(toFindResult)),
      findOne: (classRef, query, options) =>
        read("findOne", classRef, query, options).pipe(Effect.map((rows) => rows[0])),
      fetchMarkup: (_class, _id, _field, reference) => {
        reads.push({ method: "fetchMarkup", reference })
        return Effect.succeed(fixture.markup[reference] ?? "")
      }
    })
  }
}
