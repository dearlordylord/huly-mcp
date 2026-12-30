import { Schema } from "effect"
import { FactSource } from "./paired-tasks.mjs"
import { makePairedReportSchema } from "./paired-report.mjs"

const Name = Schema.NonEmptyString
const Count = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))
const Digest = Schema.String.pipe(Schema.check(Schema.isPattern(/^[a-f0-9]{64}$/)))
export const CliMode = Schema.Literals(["human", "json"])
export const cliTaskNames = ["open", "assigned-open", "known-issue-detail", "compact-list-30", "working-context"]
const inventory = ["human", "json"].flatMap(mode => cliTaskNames.map(task => `${task}:${mode}`)).sort()
export const completeCliInventory = tasks => {
  const actual = tasks.map(task => `${task.task}:${task.profile}`).sort()
  return actual.length === inventory.length && actual.every((key, index) => key === inventory[index])
}
export const CliRequest = Schema.Struct({
  label: Name,
  argv: Schema.NonEmptyArray(Schema.String),
  operation: Name,
  arguments: Schema.Record(Schema.String, Schema.Json),
  error: Schema.Boolean,
  warnings: Schema.Array(Name),
  humanProjection: Schema.optionalKey(Schema.Struct({ exact: Schema.String }))
})
const Component = Schema.Struct({ requests: Schema.NonEmptyArray(CliRequest), facts: Schema.Record(Name, FactSource) })
export const CliManifest = Schema.Struct({
  version: Schema.Literal(1),
  tasks: Schema.NonEmptyArray(Schema.Struct({
    task: Name,
    profile: CliMode,
    expectedFacts: Schema.Record(Name, Schema.Json),
    baseline: Component,
    candidate: Component
  }))
}).check(Schema.makeFilter(manifest => completeCliInventory(manifest.tasks) ? undefined : "CLI manifest requires all five business tasks in both human and json modes, exactly once"))
const Size = Schema.Struct({ utf8Bytes: Count, tokens: Count, sha256: Digest })
const Read = Schema.StructWithRest(Schema.Struct({ method: Name }), [Schema.Record(Schema.String, Schema.Json)])
export const CliCall = Schema.Struct({
  label: Name,
  operation: Name,
  argv: Schema.NonEmptyArray(Schema.String),
  argvSerialized: Size,
  stdout: Schema.String,
  stdoutSize: Size,
  writes: Schema.Array(Schema.String),
  warningCodes: Schema.Array(Name),
  warnings: Schema.Array(Schema.Struct({ code: Name, message: Name })),
  sdkReads: Schema.Array(Read),
  sdkReadCount: Count,
  modelReadCount: Count,
  backendReadCount: Count
})
const Timing = Schema.Struct({ method: Name, elapsedNanos: Schema.String.pipe(Schema.check(Schema.isPattern(/^\d+$/))), received: Schema.Boolean })
const Totals = Schema.Struct({ commandCount: Count, sdkReads: Count, modelReads: Count, backendReads: Count, argvUtf8Bytes: Count, argvTokens: Count, stdoutUtf8Bytes: Count, stdoutTokens: Count })
const CommonTask = {
  task: Name,
  profile: CliMode,
  discovery: Schema.Literal("not applicable: CLI has no MCP discovery/schema exchange"),
  coldTiming: Schema.Tuple([]),
  timing: Schema.Array(Timing),
  calls: Schema.Array(CliCall),
  failedCommands: Schema.Array(Schema.Struct({ label: Name, argv: Schema.NonEmptyArray(Schema.String), writes: Schema.Array(Schema.String), stdout: Schema.String, stderr: Schema.String, error: Name, sdkReads: Schema.Array(Read), sdkReadCount: Count, modelReadCount: Count, backendReadCount: Count }))
}
export const CliWorkerReport = Schema.Struct({
  side: Schema.Literals(["baseline", "candidate"]),
  production: Schema.Struct({ catalogCommandCount: Count, catalogSha256: Digest, listInputSha256: Digest, contextCommandAvailable: Schema.Boolean, stateSupported: Schema.Boolean, viewSupported: Schema.Boolean }),
  tasks: Schema.Array(Schema.Union([
    Schema.Struct({ ...CommonTask, verified: Schema.Literal(true), facts: Schema.Literal("complete underlying operation facts verified"),
      presentation: Schema.Union([
        Schema.Struct({ kind: Schema.Literal("json"), equivalence: Schema.Literal("schema-decoded rendered output equals underlying operation result") }),
        Schema.Struct({ kind: Schema.Literal("human"), equivalence: Schema.Literal("projection only; full-body savings unscored"), gap: Name })
      ]), totals: Totals }),
    Schema.Struct({ ...CommonTask, verified: Schema.Literal(false), error: Name })
  ]))
})
export const CliPairedReport = makePairedReportSchema(CliWorkerReport, {
  encodingModuleSha256: Digest,
  tokenizer: Schema.Struct({ package: Schema.Literal("js-tiktoken"), version: Schema.Literal("1.0.21"), encoding: Schema.Literal("o200k_base"), dataSha256: Digest })
}).check(Schema.makeFilter(report => {
  if (!report.accepted) return undefined
  if (report.pairs.length !== report.repetitions) return "accepted CLI report requires every repetition"
  for (const pair of report.pairs) {
    if (pair.observations.length !== 2 || new Set(pair.observations.map(observation => observation.side)).size !== 2) return "accepted CLI report requires both sides"
    for (const observation of pair.observations) {
      if (!completeCliInventory(observation.tasks) || observation.tasks.some(task => !task.verified)) return "accepted CLI report requires all five verified tasks in both human and json modes"
    }
  }
  return undefined
}))
export const encodeCliPairedReport = Schema.encodeSync(Schema.fromJsonString(CliPairedReport, { space: 2 }))
