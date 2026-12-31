import { Schema } from "effect"
import { WorkerReport } from "./paired-tasks.mjs"
import { PackageVersions } from "./provenance.mjs"

const Name = Schema.NonEmptyString
const Count = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))
const Sha256 = Schema.String.pipe(Schema.check(Schema.isPattern(/^[a-f0-9]{64}$/)))
const Revision = Schema.String.pipe(Schema.check(Schema.isPattern(/^[a-f0-9]{40}$/)))
const FileHashes = Schema.Record(Name, Sha256)
const SourceFiles = Schema.Array(Schema.Struct({ path: Name, sha256: Sha256 })).check(
  Schema.makeFilter(files => new Set(files.map(file => file.path)).size === files.length ? undefined : "source paths must be unique")
)
const Source = Schema.Struct({
  sourceRevision: Revision,
  sourceFiles: SourceFiles,
  status: Schema.String,
  evidence: Schema.optionalKey(Name)
})
const Side = WorkerReport.fields.side
const Failure = Schema.Union([
  Schema.Struct({ repetition: Count, side: Side, status: Schema.NullOr(Schema.Int), signal: Schema.NullOr(Name), error: Name, stderr: Schema.NullOr(Schema.String) }),
  Schema.Struct({ repetition: Count, side: Side, task: Name, error: Name }),
  Schema.Struct({ error: Name, phase: Schema.Literal("paired driver") })
])
const Milliseconds = Schema.Number.pipe(Schema.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)))
const PairOrder = Schema.Union([Schema.Tuple([Schema.Literal("baseline"), Schema.Literal("candidate")]), Schema.Tuple([Schema.Literal("candidate"), Schema.Literal("baseline")])])
const ReportFields = {
  version: Schema.Literal(2),
  advisory: Name,
  provenance: Schema.Struct({
    baseline: Source,
    candidate: Source,
    harnessHashes: FileHashes,
    controlHashes: FileHashes,
    manifestSha256: Sha256,
    packageVersions: PackageVersions,
    node: Name,
    platform: Name,
    arch: Name,
    bundles: Schema.optionalKey(Schema.Struct({ baseline: Sha256, candidate: Sha256 }))
  }),
  repetitions: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(5))),
  summaries: Schema.Array(Schema.Struct({ task: Name, profile: Name, side: Side, unit: Schema.Literal("milliseconds"), count: Schema.Int.pipe(Schema.check(Schema.isGreaterThan(0))), min: Milliseconds, median: Milliseconds, max: Milliseconds }))
}
export const makePairedReportSchema = (workerReport, extraProvenance = {}) => {
  const fields = {
    ...ReportFields,
    provenance: Schema.Struct({ ...ReportFields.provenance.fields, ...extraProvenance }),
    pairs: Schema.Array(Schema.Struct({
      repetition: Count,
      order: PairOrder,
      observations: Schema.Array(workerReport)
    }))
  }
  return Schema.Union([
    Schema.Struct({ ...fields, accepted: Schema.Literal(true), failures: Schema.Tuple([]) }),
    Schema.Struct({ ...fields, accepted: Schema.Literal(false), failures: Schema.Array(Failure) })
  ])
}
export const PairedReport = makePairedReportSchema(WorkerReport)
export const encodePairedReport = Schema.encodeSync(Schema.fromJsonString(PairedReport, { space: 2 }))
