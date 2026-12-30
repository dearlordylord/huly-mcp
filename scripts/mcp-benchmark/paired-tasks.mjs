import assert from "node:assert/strict"
import { Schema } from "effect"

const Name = Schema.NonEmptyString
const Request = Schema.Struct({
  name: Name,
  arguments: Schema.Record(Schema.String, Schema.Json),
  error: Schema.Boolean,
  warnings: Schema.Array(Name)
})
const FactSource = Schema.Struct({ call: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))), path: Schema.Array(Schema.Union([Schema.String, Schema.Int])) })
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

export const checkFacts = (task, side, responses) => {
  const sources = task[side].facts
  assert.ok(Object.keys(task.expectedFacts).length > 0, `${task.task}: expected facts required`)
  assert.deepEqual(Object.keys(sources).sort(), Object.keys(task.expectedFacts).sort(), `${task.task}: fact coverage`)
  for (const [fact, source] of Object.entries(sources)) {
    assert.ok(source.call < responses.length, `${task.task}:${fact}: missing component response`)
    const actual = source.path.reduce((value, key) => {
      assert.ok(value !== null && typeof value === "object" && Object.hasOwn(value, key), `${task.task}:${fact}: missing ${key}`)
      return value[key]
    }, responses[source.call])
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
    discovery: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
    calls: Schema.Array(Schema.Record(Schema.String, Schema.Json))
  }))
})
