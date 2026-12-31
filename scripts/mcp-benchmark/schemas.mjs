import { PackageVersions } from "./provenance.mjs"
import { Schema } from "effect"
import { ClientKindSchema, ToolExposureModeSchema, ToolModeConfigSchema } from "../../src/mcp/tool-mode.ts"

const Count = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))
const Digest = Schema.String.pipe(Schema.check(Schema.isPattern(/^[a-f0-9]{64}$/)))
const Names = Schema.Array(Schema.String)
export const Metric = Schema.Struct({ utf8Bytes: Count, tokens: Count })
export const StructuredMetric = Schema.Struct({ ...Metric.fields, sha256: Digest })
const WireFields = {
  framing: Schema.String,
  requestUtf8Bytes: Count,
  responseUtf8Bytes: Count,
  requestSha256: Digest,
  responseSha256: Digest
}
const Exposure = Schema.Struct({
  configuredMode: ToolModeConfigSchema,
  resolvedMode: ToolExposureModeSchema,
  clientKind: ClientKindSchema,
  proxyOutputStrict: Schema.Boolean,
  visibleToolCount: Count,
  nativeVisibleToolCount: Count,
  proxyCandidateToolCount: Count,
  proxyToolNames: Names
})
const Profile = Schema.Struct({
  name: Schema.String,
  client: Schema.String,
  mode: ToolModeConfigSchema,
  strict: Schema.Boolean,
  scoped: Schema.Boolean
})
export const Discovery = Schema.Struct({
  profile: Profile,
  exposure: Exposure,
  listedNames: Names,
  count: Count,
  namesDescriptionInput: Metric,
  fullDefinitions: Metric,
  ...WireFields
})
const Read = Schema.StructWithRest(Schema.Struct({ method: Schema.String }), [
  Schema.Record(Schema.String, Schema.Json)
])
export const Call = Schema.Struct({
  label: Schema.String,
  name: Schema.String,
  arguments: Schema.Record(Schema.String, Schema.Json),
  kind: Schema.Literals(["discovery", "invocation"]),
  sdkReads: Schema.Array(Read),
  sdkReadCount: Count,
  modelReadCount: Count,
  backendReadCount: Count,
  ...WireFields,
  textRepresentation: Metric,
  structuredResult: Schema.optionalKey(StructuredMetric),
  warningCodes: Names,
  isError: Schema.Boolean
})
const RecallCount = Schema.Struct({ hits: Count, total: Count })
const Recall = Schema.Struct({
  set: Schema.String,
  eligible: Count,
  top1: RecallCount,
  top5: RecallCount,
  cases: Schema.Array(
    Schema.Struct({
      query: Schema.String,
      acceptable: Names,
      relevantVisible: Names,
      returnedNames: Names,
      eligible: Schema.Boolean,
      top1: Schema.Boolean,
      top5: Schema.Boolean
    })
  )
})
const ReturnedIds = Schema.Union([Names, Schema.Record(Schema.String, Schema.Union([Schema.String, Names]))])
const Path = Schema.Struct({
  discoveryCalls: Count,
  invocationCalls: Count,
  backendReads: Count,
  sdkReads: Count,
  modelReads: Count,
  requestUtf8Bytes: Count,
  responseUtf8Bytes: Count,
  textTokens: Count,
  structuredResultTokens: Count,
  catalogTokens: Count,
  labels: Names
})
const Task = Schema.Struct({
  task: Schema.String,
  calls: Schema.optionalKey(Count),
  returnedIds: ReturnedIds,
  semanticChecks: Names,
  gap: Schema.optionalKey(Schema.String),
  paths: Schema.optionalKey(Schema.Struct({ knownTool: Path, coldDiscovery: Path }))
})
const Regression = Schema.Struct({
  profile: Schema.String,
  label: Schema.String,
  metric: Schema.String,
  before: Count,
  after: Count
})
export const Report = Schema.Struct({
  formatVersion: Schema.Literal(1),
  control: Schema.Literal("mcp-discovery-issue-reads-v1"),
  provenance: Schema.Struct({
    sourceRevision: Schema.String,
    packageVersions: Schema.optionalKey(PackageVersions),
    catalogSha256: Digest,
    node: Schema.String,
    platform: Schema.String,
    arch: Schema.String,
    tokenizer: Schema.Struct({
      package: Schema.Literal("js-tiktoken"),
      version: Schema.Literal("1.0.21"),
      encoding: Schema.Literal("o200k_base"),
      dataSha256: Digest
    }),
    fixtureSha256: Digest,
    expectationSha256: Digest,
    clientEvidence: Schema.String,
    timing: Schema.String
  }),
  profiles: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      discovery: Discovery,
      recall: Schema.optionalKey(Schema.Array(Recall)),
      tasks: Schema.Array(Task),
      calls: Schema.Array(Call),
      counts: Schema.Struct({
        discovery: Count,
        invocations: Count,
        backendReads: Count,
        sdkReads: Count,
        modelReads: Count
      }),
      gateMetrics: Schema.optionalKey(
        Schema.Struct({ searchMedianTokens: Schema.Number, schemaMedianTokens: Schema.Number })
      )
    })
  ),
  comparison: Schema.optionalKey(
    Schema.Struct({ regressions: Schema.Array(Regression), budgets: Schema.String, verified: Schema.Boolean })
  )
})
