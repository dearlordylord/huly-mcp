#!/usr/bin/env node
import { mkdirSync, existsSync, renameSync, rmdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { Schema } from 'effect'
import { ARGUMENT_OFFSET, print, Config, Plan, Receipt, State, ReviewContext, parse, git, write, digest, verifyPlanIntegrity, snapshot, packetsFor } from './model.mjs'
import { validateReceipt } from './review.mjs'

function acceptedBaseline(path) {
  const state = parse(State, path)
  verifyPlanIntegrity(state.plan)
  if (state.receipt.plan !== state.plan.id) throw new Error('Baseline receipt does not match accepted plan.')
  return state
}
function reviewContext(directory, plan, baseline) {
  const path = join(directory, 'baseline.json')
  if (!existsSync(path)) return { capabilities: [], invalidated: [], dependencyReviewRequired: true }
  const previous = parse(State, path).receipt
  if (previous.plan !== baseline?.id) throw new Error('Baseline review does not match accepted baseline.')
  const capabilities = previous.capabilities
  const invalidated = capabilities.filter(capability => capability.references.some(reference => {
    const before = baseline.snapshots.find(item => item.name === reference.repository)?.files.find(file => file.path === reference.path)
    const after = plan.snapshots.find(item => item.name === reference.repository)?.files.find(file => file.path === reference.path)
    return JSON.stringify(before) !== JSON.stringify(after)
  })).map(capability => capability.id)
  const repinned = capabilities.map(capability => ({ ...capability, references: capability.references.map(reference => {
    if (invalidated.includes(capability.id)) return reference
    const source = plan.snapshots.find(item => item.name === reference.repository)
    const exists = source?.files.some(file => file.path === reference.path)
    return { ...reference, commit: exists ? source.commit : reference.commit }
  }) }))
  return { capabilities: repinned, invalidated, dependencyReviewRequired: true }
}
function prepare(command, config, directory, priorPlanPath) {
  const baselinePath = join(directory, 'baseline.json')
  if (command === 'init' && existsSync(baselinePath)) throw new Error('Baseline exists; use advance or a separate output directory.')
  if (command === 'advance' && !existsSync(baselinePath)) throw new Error('Accepted baseline required.')
  const baseline = command === 'preview' ? parse(Plan, priorPlanPath) : existsSync(baselinePath) ? acceptedBaseline(baselinePath).plan : undefined
  const snapshots = Object.entries(config.repositories).map(([name, repo]) => snapshot(name, repo))
  for (const current of snapshots) {
    const previous = baseline?.snapshots.find(item => item.name === current.name)
    if (previous) git(current.path, 'merge-base', '--is-ancestor', previous.commit, current.commit)
  }
  const packets = snapshots.flatMap(current => packetsFor(current, baseline?.snapshots.find(item => item.name === current.name)))
  const content = { mode: command, base: baseline?.id ?? null, snapshots, packets }
  const plan = { id: digest(content), ...content }
  const planPath = join(directory, `${plan.id}.json`)
  if (!existsSync(planPath)) write(Plan, planPath, plan)
  const contextPath = join(directory, `${plan.id}.review-context.json`)
  if (!existsSync(contextPath)) write(ReviewContext, contextPath, command === 'preview' ? { capabilities: [], invalidated: [], dependencyReviewRequired: true } : reviewContext(directory, plan, baseline))
  print({ plan: planPath, packets: packets.length, baselinePromoted: false, semanticBaselineAccepted: command === 'advance', dependencyReview: 'Each changed module requires dependent capability review, including dynamic registrations and external contracts.' })
}
function verifyPlan(config, plan) {
  verifyPlanIntegrity(plan)
  for (const [name, repository] of Object.entries(config.repositories)) {
    const expected = plan.snapshots.find(item => item.name === name)
    const actual = snapshot(name, repository)
    if (!expected || expected.commit !== actual.commit || digest(expected.files) !== digest(actual.files)) {
      throw new Error('Configuration does not match pinned plan.')
    }
  }
}
function status(config, planPath, receiptPath) {
  const plan = parse(Plan, planPath)
  verifyPlan(config, plan)
  const receipt = receiptPath ? parse(Receipt, receiptPath) : { plan: plan.id, capabilities: [], packets: [] }
  if (receipt.plan !== plan.id) throw new Error('Receipt belongs to another plan.')
  const ids = receipt.packets.map(packet => packet.id)
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate review packet IDs.')
  const known = new Set(plan.packets.map(packet => packet.id))
  if (ids.some(id => !known.has(id))) throw new Error('Unknown review packet ID.')
  const reviewed = new Set(receipt.packets.filter(packet => packet.disposition === 'reviewed').map(packet => packet.id))
  const pending = plan.packets.filter(packet => !reviewed.has(packet.id))
  print({ plan: plan.id, total: plan.packets.length, reviewed: reviewed.size, unresolved: receipt.packets.filter(packet => packet.disposition === 'unresolved').length, pending: pending.length, next: pending[0] ?? null, capabilities: receipt.capabilities.length, baselinePromoted: false })
}
function check(config, directory, planPath, receiptPath, accept) {
  const plan = parse(Plan, planPath)
  if (accept && plan.mode === 'preview') throw new Error('Preview cannot be accepted; initialize and review a real baseline.')
  verifyPlan(config, plan)
  const receipt = parse(Receipt, receiptPath)
  if (receipt.plan !== plan.id) throw new Error('Receipt belongs to another plan.')
  const priorStatePath = join(directory, 'baseline.json')
  const prior = existsSync(priorStatePath) ? acceptedBaseline(priorStatePath) : undefined
  const reviewedPackets = validateReceipt(plan, receipt, prior)
  if (accept) {
    const temporary = join(directory, 'baseline.pending.json')
    write(State, temporary, { plan, receipt })
    renameSync(temporary, join(directory, 'baseline.json'))
  }
  print({ reviewedPackets, baselinePromoted: accept, limitation: 'Receipt shape and evidence existence verified; semantic accuracy requires agent review.' })
}
function lockedCheck(config, directory, planPath, receiptPath, accept) {
  if (!accept) return check(config, directory, planPath, receiptPath, false)
  const lock = join(directory, '.accept-lock')
  mkdirSync(lock)
  try { check(config, directory, planPath, receiptPath, true) } finally { rmdirSync(lock) }
}
try {
  const [command, configPath, planPath, receiptPath] = Schema.decodeUnknownSync(Schema.Array(Schema.String))(process.argv.slice(ARGUMENT_OFFSET))
  const config = parse(Config, configPath)
  const directory = resolve(config.output)
  mkdirSync(directory, { recursive: true })
  if (['init', 'advance', 'preview'].includes(command)) prepare(command, config, directory, planPath)
  else if (command === 'status') status(config, planPath, receiptPath)
  else if (['check', 'accept'].includes(command)) lockedCheck(config, directory, planPath, receiptPath, command === 'accept')
  else throw new Error('Usage: cli.mjs init|advance CONFIG; cli.mjs preview CONFIG PRIOR_PLAN; cli.mjs status CONFIG PLAN [RECEIPT]; cli.mjs check|accept CONFIG PLAN RECEIPT')
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : 'Reconciliation failed') + '\n')
  process.exitCode = 1
}
