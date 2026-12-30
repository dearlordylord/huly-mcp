import assert from "node:assert/strict"
import { Schema } from "effect"
import { Call, Discovery } from "./schemas.mjs"

const Name = Schema.NonEmptyString
const Request = Schema.Struct({
  name: Name,
  arguments: Schema.Record(Schema.String, Schema.Json),
  error: Schema.Boolean,
  warnings: Schema.Array(Name)
})
const Index = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))
const Path = Schema.Array(Schema.Union([Schema.String, Index]))
const ScalarSource = Schema.Struct({ call: Index, path: Path })
const CollectedSource = Schema.Struct({
  sources: Schema.NonEmptyArray(ScalarSource),
  orderBy: Schema.optionalKey(Schema.Struct({ field: Name, direction: Schema.Literals(["ascending", "descending"]) })),
  fields: Schema.optionalKey(Schema.NonEmptyArray(Name)),
  tail: Schema.optionalKey(Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))))
})
export const FactSource = Schema.Union([ScalarSource, CollectedSource])
const Component = Schema.Struct({ requests: Schema.NonEmptyArray(Request), facts: Schema.Record(Name, FactSource) })
export const TaskManifest = Schema.Struct({
  version: Schema.Literal(1),
  tasks: Schema.NonEmptyArray(Schema.Struct({
    task: Name,
    profile: Schema.Literals(["auto-codex", "auto-claude-code", "pinned-proxy", "strict-issues"]),
    expectedFacts: Schema.Record(Name, Schema.Json),
    baseline: Component,
    candidate: Component,
    gap: Schema.optionalKey(Name)
  }))
})

const collectFactRows = (source, read, label) => {
  const rows = source.sources.flatMap(location => {
    const value = read(location)
    assert.ok(Array.isArray(value), `${label}: collection must be an array`)
    return value
  })
  const ordering = source.orderBy
  if (ordering !== undefined)
    for (const row of rows) assert.ok(row !== null && typeof row === "object" && (typeof row[ordering.field] === "number" || typeof row[ordering.field] === "string"), `${label}: invalid sort field`)
  const ordered = ordering === undefined ? rows : rows.toSorted((left, right) =>
    (left[ordering.field] < right[ordering.field] ? -1 : left[ordering.field] > right[ordering.field] ? 1 : 0) * (ordering.direction === "ascending" ? 1 : -1))
  const selected = source.tail === undefined ? ordered : ordered.slice(-source.tail)
  return source.fields === undefined ? selected : selected.map(row => {
    assert.ok(row !== null && typeof row === "object" && !Array.isArray(row), `${label}: projection requires an object`)
    return Object.fromEntries(source.fields.filter(field => Object.hasOwn(row, field)).map(field => [field, row[field]]))
  })
}

export const checkFacts = (task, side, responses) => {
  const sources = task[side].facts
  assert.ok(Object.keys(task.expectedFacts).length > 0, `${task.task}: expected facts required`)
  assert.deepEqual(Object.keys(sources).sort(), Object.keys(task.expectedFacts).sort(), `${task.task}: fact coverage`)
  for (const [fact, rawSource] of Object.entries(sources)) {
    const source = Schema.decodeUnknownSync(FactSource)(rawSource, { onExcessProperty: "error" })
    const read = ({ call, path }) => {
      assert.ok(call < responses.length, `${task.task}:${fact}: missing component response`)
      return path.reduce((value, key) => {
        assert.ok(value !== null && typeof value === "object" && Object.hasOwn(value, key), `${task.task}:${fact}: missing ${key}`)
        return value[key]
      }, responses[call])
    }
    const actual = "sources" in source ? collectFactRows(source, read, `${task.task}:${fact}`) : read(source)
    assert.deepEqual(actual, task.expectedFacts[fact], `${task.task}:${side}:${fact}`)
  }
}

export const pairOrder = repetition => repetition % 2 === 0 ? ["baseline", "candidate"] : ["candidate", "baseline"]
export const spread = samples => {
  assert.ok(samples.length > 0, "timing samples required")
  const ordered = samples.toSorted((left, right) => left - right)
  const middle = Math.floor(ordered.length / 2)
  return { count: ordered.length, min: ordered[0], median: ordered.length % 2 === 0 ? (ordered[middle - 1] + ordered[middle]) / 2 : ordered[middle], max: ordered.at(-1) }
}

const Count = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))
const Timing = Schema.Struct({ method: Name, elapsedNanos: Schema.String.pipe(Schema.check(Schema.isPattern(/^\d+$/))), status: Schema.optionalKey(Count), received: Schema.Boolean })
export const WorkerReport = Schema.Struct({
  side: Schema.Literals(["baseline", "candidate"]),
  tasks: Schema.Array(Schema.Struct({
    task: Name,
    profile: Name,
    verified: Schema.Boolean,
    error: Schema.optionalKey(Name),
    gap: Schema.optionalKey(Name),
    coldTiming: Schema.Array(Timing),
    timing: Schema.Array(Timing),
    discovery: Schema.optionalKey(Discovery),
    calls: Schema.Array(Call)
  }))
})
