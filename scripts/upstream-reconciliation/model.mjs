import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { Schema } from 'effect'

const JSON_INDENT = 2
const MODULE_DEPTH = 2
const ARGUMENT_OFFSET = 2
const GIT_OUTPUT_LIMIT = 134217728
const RepositoryName = Schema.Literals(['huly', 'platform', 'client'])
const ChangeKind = Schema.Literals(['added', 'removed', 'modified'])
const PlanMode = Schema.Literals(['init', 'advance', 'preview'])
const Repo = Schema.Struct({ path: Schema.String, ref: Schema.String })
const Config = Schema.Struct({ repositories: Schema.Struct({ huly: Repo, platform: Repo, client: Repo }), output: Schema.String })
const File = Schema.Struct({ path: Schema.String, blob: Schema.String, mode: Schema.String })
const Snapshot = Schema.Struct({ name: RepositoryName, path: Schema.String, commit: Schema.String, files: Schema.Array(File) })
const Packet = Schema.Struct({ id: Schema.String, repository: RepositoryName, module: Schema.String, changes: Schema.Array(Schema.Struct({ path: Schema.String, kind: ChangeKind })) })
const Plan = Schema.Struct({ id: Schema.String, mode: PlanMode, base: Schema.NullOr(Schema.String), snapshots: Schema.Array(Snapshot), packets: Schema.Array(Packet) })
const Reference = Schema.Struct({ repository: RepositoryName, path: Schema.String, commit: Schema.String })
const Support = Schema.Literals(['supported', 'partial', 'absent', 'excluded', 'unresolved'])
const SourceSupport = Schema.Struct({ huly: Support, platform: Support, client: Support })
const Capability = Schema.Struct({ id: Schema.String, behavior: Schema.String, references: Schema.Array(Reference), support: SourceSupport, verification: Schema.Literals(['passed', 'failed', 'pending', 'not-applicable']), evidence: Schema.Array(Schema.String), rationale: Schema.String })
const Receipt = Schema.Struct({ plan: Schema.String, capabilities: Schema.Array(Capability), packets: Schema.Array(Schema.Struct({ id: Schema.String, disposition: Schema.Literals(['reviewed', 'unresolved']), evidence: Schema.Array(Schema.String), capabilities: Schema.Array(Schema.String), rationale: Schema.String })) })
const State = Schema.Struct({ plan: Plan, receipt: Receipt })
const ReviewContext = Schema.Struct({ capabilities: Schema.Array(Capability), invalidated: Schema.Array(Schema.String), dependencyReviewRequired: Schema.Boolean })
const PreparationResult = Schema.Struct({ plan: Schema.String, packets: Schema.Number, baselinePromoted: Schema.Boolean, semanticBaselineAccepted: Schema.Boolean, dependencyReview: Schema.String })
const StatusResult = Schema.Struct({ plan: Schema.String, total: Schema.Number, reviewed: Schema.Number, unresolved: Schema.Number, pending: Schema.Number, next: Schema.NullOr(Packet), capabilities: Schema.Number, baselinePromoted: Schema.Boolean })
const CheckResult = Schema.Struct({ reviewedPackets: Schema.Number, baselinePromoted: Schema.Boolean, limitation: Schema.String })
const Result = Schema.Union([PreparationResult, StatusResult, CheckResult])
const print = value => process.stdout.write(JSON.stringify(Schema.decodeUnknownSync(Result)(value)) + '\n')

const parse = (schema, path) => Schema.decodeUnknownSync(schema)(JSON.parse(readFileSync(path, 'utf8')))
const git = (path, ...args) => execFileSync('git', ['-C', path, ...args], { encoding: 'utf8', maxBuffer: GIT_OUTPUT_LIMIT })
const write = (schema, path, value) => writeFileSync(path, JSON.stringify(Schema.decodeUnknownSync(schema)(value), null, JSON_INDENT) + '\n', { flag: 'wx' })
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
function verifyPlanIntegrity(plan) {
  const { id, ...content } = plan
  if (digest(content) !== id) throw new Error('Plan integrity mismatch.')
  return plan
}
function snapshot(name, repository) {
  const path = resolve(repository.path)
  const commit = git(path, 'rev-parse', '--verify', `${repository.ref}^{commit}`).trim()
  const files = git(path, 'ls-tree', '-rz', '--full-tree', commit).split('\0').filter(Boolean).map(entry => {
    const tab = entry.indexOf('\t')
    const [mode, , blob] = entry.slice(0, tab).split(' ')
    return Schema.decodeUnknownSync(File)({ mode, blob, path: entry.slice(tab + 1) })
  })
  return { name, path, commit, files }
}
function changes(before, after) {
  const prior = new Map(before.map(file => [file.path, file]))
  const next = new Map(after.map(file => [file.path, file]))
  const paths = [...new Set([...prior.keys(), ...next.keys()])].sort((a, b) => a.localeCompare(b))
  return paths.filter(path => JSON.stringify(prior.get(path)) !== JSON.stringify(next.get(path))).map(path => ({ path, kind: !prior.has(path) ? 'added' : !next.has(path) ? 'removed' : 'modified' }))
}
function packetsFor(current, previous) {
  const groups = new Map()
  for (const change of changes(previous?.files ?? [], current.files)) {
    const module = change.path.split('/').slice(0, MODULE_DEPTH).join('/')
    const group = groups.get(module) ?? []
    group.push(change)
    groups.set(module, group)
  }
  return [...groups].map(([module, changes]) => ({ id: digest([current.name, current.commit, module, changes]), repository: current.name, module, changes }))
}

export { JSON_INDENT, ARGUMENT_OFFSET, print, Config, Plan, Receipt, State, ReviewContext, parse, git, write, digest, verifyPlanIntegrity, snapshot, packetsFor }
