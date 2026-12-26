#!/usr/bin/env node
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Schema } from 'effect'
import { ARGUMENT_OFFSET, Plan, Receipt, digest, parse } from './model.mjs'

const FragmentIds = Schema.Array(Schema.String)
const ParentReadiness = Schema.Struct({
  reviewed: FragmentIds,
  pending: FragmentIds,
  integration: Schema.optionalKey(Schema.String),
  promotion: Schema.optionalKey(Schema.String),
  baselineAccepted: Schema.optionalKey(Schema.Boolean)
})
const ReadinessSnapshot = Schema.Struct({
  basis: Schema.String,
  plan: Schema.optionalKey(Schema.String),
  parents: Schema.Record(Schema.String, ParentReadiness)
})
const IssueCode = Schema.Literals([
  'duplicate-fragment',
  'conflicting-integration-and-promotion',
  'reviewed-and-pending-fragment',
  'integration-claimed-with-pending-fragments',
  'integration-claimed-with-original-packets-remaining',
  'no-pending-fragments-integration-unconfirmed',
  'original-packets-reviewed-snapshot-still-pending',
  'snapshot-claims-baseline-acceptance'
])
const ParentReport = Schema.Struct({
  module: Schema.String,
  reviewedFragments: FragmentIds,
  pendingFragments: FragmentIds,
  integration: Schema.optionalKey(Schema.String),
  promotion: Schema.optionalKey(Schema.String),
  reviewedOriginalPacketIds: Schema.Array(Schema.String),
  remainingOriginalPacketIds: Schema.Array(Schema.String),
  issues: Schema.Array(IssueCode)
})
const ClosureReport = Schema.Struct({
  plan: Schema.String,
  inputs: Schema.Struct({ plan: Schema.String, receipt: Schema.String, readiness: Schema.String }),
  sourceCoverage: Schema.Struct({
    totalOriginalPackets: Schema.Natural,
    reviewedOriginalPackets: Schema.Natural,
    unresolvedOriginalPackets: Schema.Natural,
    missingOriginalPackets: Schema.Natural,
    remainingOriginalPackets: Plan.fields.packets,
    unresolvedOriginalPacketIds: Schema.Array(Schema.String),
    missingOriginalPacketIds: Schema.Array(Schema.String)
  }),
  parentReadiness: Schema.Struct({
    advisory: Schema.Literals([true]),
    binding: Schema.Literals(['plan-id-only', 'unbound-snapshot']),
    basis: Schema.String,
    parents: Schema.Array(ParentReport)
  }),
  baselinePromoted: Schema.Literals([false]),
  baselineAcceptance: Schema.Literals(['not-assessed']),
  limitation: Schema.String
})
const INTEGRATED_SOURCE_SCOPE = 'root-promoted-source-scope'

function parseInput(schema, path, label) {
  try { return parse(schema, path) }
  catch { throw new Error(`Cannot read or decode ${label}.`) }
}

function requireUnique(ids, message) {
  if (new Set(ids).size !== ids.length) throw new Error(message)
}

function parseInputs(paths) {
  const plan = parseInput(Plan, paths.plan, 'canonical plan')
  const receipt = parseInput(Receipt, paths.receipt, 'canonical receipt')
  const readiness = parseInput(ReadinessSnapshot, paths.readiness, 'parent readiness snapshot')
  const { id, ...content } = plan
  if (digest(content) !== id) throw new Error('Plan integrity mismatch.')
  if (receipt.plan !== id) throw new Error('Receipt belongs to another plan.')
  if (readiness.plan !== undefined && readiness.plan !== id) throw new Error('Readiness snapshot belongs to another plan.')
  requireUnique(plan.packets.map(packet => packet.id), 'Duplicate original plan packet IDs.')
  requireUnique(receipt.packets.map(packet => packet.id), 'Duplicate receipt packet IDs.')
  const known = new Set(plan.packets.map(packet => packet.id))
  if (receipt.packets.some(packet => !known.has(packet.id))) throw new Error('Unknown receipt packet ID.')
  const modules = new Set(plan.packets.map(packet => packet.module))
  if (Object.keys(readiness.parents).some(module => !modules.has(module))) throw new Error('Unknown readiness parent module.')
  return { plan, receipt, readiness }
}

function parentReport(module, parent, packets, reviewed) {
  const modulePackets = packets.filter(packet => packet.module === module)
  const reviewedOriginalPacketIds = modulePackets.filter(packet => reviewed.has(packet.id)).map(packet => packet.id)
  const remainingOriginalPacketIds = modulePackets.filter(packet => !reviewed.has(packet.id)).map(packet => packet.id)
  const conflictingIntegration = parent.integration !== undefined && parent.promotion !== undefined &&
    (parent.integration === INTEGRATED_SOURCE_SCOPE) !== (parent.promotion === INTEGRATED_SOURCE_SCOPE)
  const integrated = !conflictingIntegration &&
    (parent.integration === INTEGRATED_SOURCE_SCOPE || parent.promotion === INTEGRATED_SOURCE_SCOPE)
  const hasPending = parent.pending.length > 0
  const issues = [
    ...(new Set(parent.reviewed).size !== parent.reviewed.length || new Set(parent.pending).size !== parent.pending.length ? ['duplicate-fragment'] : []),
    ...(conflictingIntegration ? ['conflicting-integration-and-promotion'] : []),
    ...(parent.reviewed.some(id => parent.pending.includes(id)) ? ['reviewed-and-pending-fragment'] : []),
    ...(integrated && hasPending ? ['integration-claimed-with-pending-fragments'] : []),
    ...(integrated && remainingOriginalPacketIds.length > 0 ? ['integration-claimed-with-original-packets-remaining'] : []),
    ...(!hasPending && !integrated ? ['no-pending-fragments-integration-unconfirmed'] : []),
    ...(hasPending && remainingOriginalPacketIds.length === 0 ? ['original-packets-reviewed-snapshot-still-pending'] : []),
    ...(parent.baselineAccepted === true ? ['snapshot-claims-baseline-acceptance'] : [])
  ]
  return {
    module,
    reviewedFragments: parent.reviewed,
    pendingFragments: parent.pending,
    ...(parent.integration === undefined ? {} : { integration: parent.integration }),
    ...(parent.promotion === undefined ? {} : { promotion: parent.promotion }),
    reviewedOriginalPacketIds,
    remainingOriginalPacketIds,
    issues
  }
}

function buildReport(paths, { plan, readiness, receipt }) {
  const reviewed = new Set(receipt.packets.filter(packet => packet.disposition === 'reviewed').map(packet => packet.id))
  const received = new Set(receipt.packets.map(packet => packet.id))
  const unresolvedOriginalPacketIds = receipt.packets.filter(packet => packet.disposition === 'unresolved').map(packet => packet.id)
  const missingOriginalPacketIds = plan.packets.filter(packet => !received.has(packet.id)).map(packet => packet.id)
  return {
    plan: plan.id,
    inputs: paths,
    sourceCoverage: {
      totalOriginalPackets: plan.packets.length,
      reviewedOriginalPackets: reviewed.size,
      unresolvedOriginalPackets: unresolvedOriginalPacketIds.length,
      missingOriginalPackets: missingOriginalPacketIds.length,
      remainingOriginalPackets: plan.packets.filter(packet => !reviewed.has(packet.id)),
      unresolvedOriginalPacketIds,
      missingOriginalPacketIds
    },
    parentReadiness: {
      advisory: true,
      binding: readiness.plan === undefined ? 'unbound-snapshot' : 'plan-id-only',
      basis: readiness.basis,
      parents: Object.entries(readiness.parents).map(([module, parent]) => parentReport(module, parent, plan.packets, reviewed))
    },
    baselinePromoted: false,
    baselineAcceptance: 'not-assessed',
    limitation: 'Original packet dispositions describe receipt source coverage only. Parent fragment lists are advisory and cannot establish exhaustive allocation, fresh integration, semantic correctness, live compatibility or accepted baseline state. No inputs or accepted state were changed.'
  }
}

function main(args) {
  if (args.length !== 3 || args.some(path => path.length === 0)) {
    throw new Error('Usage: closure-report.mjs PLAN RECEIPT PARENT_READINESS')
  }
  const [plan, receipt, readiness] = args.map(path => resolve(path))
  const paths = { plan, receipt, readiness }
  const report = Schema.decodeUnknownSync(ClosureReport)(buildReport(paths, parseInputs(paths)))
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(ARGUMENT_OFFSET)) }
  catch (error) {
    process.stderr.write((error instanceof Error ? error.message : 'Closure report failed.') + '\n')
    process.exitCode = 1
  }
}
