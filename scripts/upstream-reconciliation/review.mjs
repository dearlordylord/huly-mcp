import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { git } from './model.mjs'

function evidenceFile(path) {
  if (!existsSync(resolve(path)) || !statSync(resolve(path)).isFile()) throw new Error(`Missing evidence file: ${path}`)
}
function sourceReference(plan, prior, reference) {
  if (!/^[a-f0-9]{40}$/.test(reference.commit)) throw new Error('Source reference commit must be a full Git object ID.')
  const sources = [...plan.snapshots, ...(prior?.plan.snapshots ?? [])]
  const source = sources.find(item => item.name === reference.repository && item.commit === reference.commit)
  if (source?.files.some(file => file.path === reference.path)) return
  const current = plan.snapshots.find(item => item.name === reference.repository)
  if (!current) throw new Error('Unknown source repository.')
  git(current.path, 'merge-base', '--is-ancestor', reference.commit, current.commit)
  const files = git(current.path, 'ls-tree', '-rz', '--full-tree', reference.commit).split('\0')
  if (!files.some(entry => entry.slice(entry.indexOf('\t') + 1) === reference.path)) throw new Error('Reference outside pinned source history.')
}
function capabilityEvidence(plan, prior, capability) {
  if (Object.values(capability.support).includes('unresolved')) throw new Error('Unresolved capability investigation.')
  capability.evidence.forEach(evidenceFile)
  if (!capability.references.length || !capability.rationale) throw new Error('Capability requires source evidence and rationale.')
  capability.references.forEach(reference => sourceReference(plan, prior, reference))
}
function packetEvidence(packet, receipt, retained) {
  const review = receipt.packets.find(item => item.id === packet.id)
  if (!review || review.disposition !== 'reviewed' || review.evidence.length === 0 || review.rationale.length === 0) throw new Error(`Unreviewed packet ${packet.id}`)
  for (const id of review.capabilities) if (!retained.has(id)) throw new Error('Unknown capability ID in packet.')
  review.evidence.forEach(evidenceFile)
}
export function validateReceipt(plan, receipt, prior) {
  if (plan.base !== (prior?.plan.id ?? null)) throw new Error('Stale plan baseline.')
  const retained = new Set(receipt.capabilities.map(capability => capability.id))
  if (retained.size !== receipt.capabilities.length) throw new Error('Duplicate capability IDs.')
  for (const capability of prior?.receipt.capabilities ?? []) {
    if (!retained.has(capability.id)) throw new Error(`Prior capability lost: ${capability.id}`)
  }
  const ids = receipt.packets.map(packet => packet.id)
  if (new Set(ids).size !== ids.length || ids.length !== plan.packets.length) throw new Error('Receipt coverage mismatch.')
  plan.packets.forEach(packet => packetEvidence(packet, receipt, retained))
  receipt.capabilities.forEach(capability => capabilityEvidence(plan, prior, capability))
  return ids.length
}
