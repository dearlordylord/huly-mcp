import { SortingOrder, type Doc } from "@hcengineering/core"
import { Effect, Layer, Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import { readFileSync } from "node:fs"
import { Diagnostics } from "../../src/huly/diagnostics.js"
import type { ToolWarning } from "../../src/domain/schemas/tool-warnings.js"
import { HulyClient, type HulyClientError, type HulyClientOperations } from "../../src/huly/client.js"
import { HulyConnectionError } from "../../src/huly/errors.js"
import { documentForTestClass, findResultForTestClass, sdkFixture } from "./huly-sdk.js"

const ContextCorpus = Schema.Struct({
  documents: Schema.Array(Schema.Record(Schema.String, Schema.Json)),
  markup: Schema.Record(Schema.String, Schema.String)
})
const loadContextCorpus = () =>
  Schema.decodeUnknownSync(Schema.fromJsonString(ContextCorpus))(
    readFileSync("test/fixtures/mcp-benchmark/corpus-v1.json", "utf8")
  )

export const contextDocuments = () =>
  sdkFixture<Array<Doc & Record<string, unknown>>>(structuredClone(loadContextCorpus().documents))
export interface ContextFixtureRead {
  readonly classRef: string
  readonly query: unknown
  readonly options: unknown
}
const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined
const matches = (value: unknown, condition: unknown): boolean => {
  if (condition === null) return value === null || value === undefined
  const values = field(condition, "$in")
  if (Array.isArray(values)) return values.some((item) => isDeepStrictEqual(value, item))
  if (typeof condition === "object" && condition !== null && Array.isArray(value))
    return value.some((item) => isDeepStrictEqual(item, condition))
  return isDeepStrictEqual(value, condition)
}
const compare = (left: unknown, right: unknown): number => {
  if (typeof left === "number" && typeof right === "number") return left - right
  return String(left) < String(right)
    ? SortingOrder.Descending
    : String(left) > String(right)
      ? SortingOrder.Ascending
      : 0
}
export const contextFixture = (
  documents = contextDocuments(),
  failedClass?: string,
  falseInverse = false,
  failure: HulyClientError = new HulyConnectionError({ message: "fixture SDK failure" })
) => {
  const corpus = loadContextCorpus()
  const reads: Array<ContextFixtureRead> = []
  const warnings: Array<ToolWarning> = []
  const select = (classRef: string, query: object, options: unknown) => {
    reads.push({ classRef, query, options })
    const sort = field(options, "sort")
    const limit = field(options, "limit")
    return documents
      .filter(
        (doc) =>
          doc._class === classRef &&
          Object.entries(query).every(([key, condition]) =>
            falseInverse && key === "blockedBy" ? true : matches(doc[key], condition)
          )
      )
      .sort((left, right) => {
        if (typeof sort !== "object" || sort === null) return 0
        for (const [key, direction] of Object.entries(sort)) {
          const difference =
            compare(left[key], right[key]) *
            (direction === SortingOrder.Descending ? SortingOrder.Descending : SortingOrder.Ascending)
          if (difference !== 0) return difference
        }
        return 0
      })
      .slice(0, typeof limit === "number" ? limit : undefined)
  }
  const findAll: HulyClientOperations["findAll"] = (classRef, query, options) =>
    classRef === failedClass
      ? Effect.fail(failure)
      : Effect.succeed(findResultForTestClass(select(classRef, query, options)))
  const findOne: HulyClientOperations["findOne"] = (classRef, query, options) =>
    Effect.succeed(documentForTestClass(select(classRef, query, options)[0]))
  return {
    reads,
    warnings,
    failure,
    layer: Layer.merge(
      Layer.succeed(Diagnostics, {
        warnAgent: (warning) =>
          Effect.sync(() => {
            warnings.push(warning)
          }),
        trail: () => Effect.void
      }),
      HulyClient.testLayer({
        findAll,
        findAllInModel: findAll,
        findOne,
        fetchMarkup: (_class, _id, _field, reference) =>
          Effect.succeed(Object.entries(corpus.markup).find(([key]) => key === reference)?.[1] ?? "")
      })
    )
  }
}
