import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { digest } from './model.mjs'

const cliPath = fileURLToPath(new URL('./closure-report.mjs', import.meta.url))
const integrated = 'root-promoted-source-scope'
const pendingIntegration = 'scheduler-authoring-candidate-independent-root-decision-required'
const invoke = args => spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' })

function fixture(run) {
  const directory = mkdtempSync(join(tmpdir(), 'reconciliation-closure-'))
  const packet = (id, repository, module) => ({ id, repository, module, changes: [{ path: `${module}/source.ts`, kind: 'added' }] })
  const content = {
    mode: 'init', base: null, snapshots: [],
    packets: [packet('huly-parent', 'huly', 'plugins/example'), packet('platform-parent', 'platform', 'plugins/example'), packet('client-parent', 'client', 'src/example')]
  }
  const plan = { id: digest(content), ...content }
  const decision = (id, disposition) => ({ id, disposition, capabilities: [], evidence: [], rationale: 'Fixture decision.' })
  const receipt = { plan: plan.id, capabilities: [], packets: [decision('huly-parent', 'reviewed'), decision('platform-parent', 'unresolved')] }
  const readiness = { basis: 'Fixture source fragment review, without acceptance.', parents: { 'plugins/example': { reviewed: ['unit-1'], pending: [], integration: pendingIntegration } } }
  const paths = { plan: join(directory, 'plan.json'), receipt: join(directory, 'receipt.json'), readiness: join(directory, 'readiness.json') }
  const write = (name, value) => writeFileSync(paths[name], JSON.stringify(value))
  for (const [name, value] of Object.entries({ plan, receipt, readiness })) write(name, value)
  try { run({ directory, plan, receipt, readiness, paths, write, decision, args: Object.values(paths) }) }
  finally { rmSync(directory, { recursive: true, force: true }) }
}

test('reports exact original remaining packets and keeps advisory readiness separate without writes', () => fixture(({ args, directory, paths, plan }) => {
  const before = Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, readFileSync(path, 'utf8')]))
  const result = invoke(args)
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual(report.sourceCoverage.remainingOriginalPackets, plan.packets.slice(1))
  assert.equal(report.sourceCoverage.reviewedOriginalPackets, 1)
  assert.equal(report.sourceCoverage.unresolvedOriginalPackets, 1)
  assert.equal(report.sourceCoverage.missingOriginalPackets, 1)
  assert.deepEqual(report.sourceCoverage.unresolvedOriginalPacketIds, ['platform-parent'])
  assert.deepEqual(report.sourceCoverage.missingOriginalPacketIds, ['client-parent'])
  assert.equal(report.parentReadiness.advisory, true)
  assert.equal(report.parentReadiness.binding, 'unbound-snapshot')
  assert.deepEqual(report.parentReadiness.parents[0].remainingOriginalPacketIds, ['platform-parent'])
  assert.deepEqual(report.parentReadiness.parents[0].issues, ['no-pending-fragments-integration-unconfirmed'])
  assert.equal(report.baselinePromoted, false)
  assert.equal(report.baselineAcceptance, 'not-assessed')
  assert.deepEqual(readdirSync(directory).sort(), ['plan.json', 'readiness.json', 'receipt.json'])
  for (const [name, path] of Object.entries(paths)) assert.equal(readFileSync(path, 'utf8'), before[name])
}))

test('empty source backlog cannot imply accepted baseline or fresh parent snapshot', () => fixture(({ args, decision, plan, readiness, receipt, write }) => {
  write('receipt', { ...receipt, packets: plan.packets.map(packet => decision(packet.id, 'reviewed')) })
  write('readiness', { ...readiness, plan: plan.id, parents: { 'plugins/example': { reviewed: [], pending: ['unit-2'], promotion: integrated, baselineAccepted: true } } })
  const result = invoke(args)
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual(report.sourceCoverage.remainingOriginalPackets, [])
  assert.equal(report.baselineAcceptance, 'not-assessed')
  assert.equal(report.parentReadiness.binding, 'plan-id-only')
  assert.deepEqual(report.parentReadiness.parents[0].issues, ['integration-claimed-with-pending-fragments', 'original-packets-reviewed-snapshot-still-pending', 'snapshot-claims-baseline-acceptance'])
}))

test('flags stale promotion and contradictory fragment lists rather than counting them as original coverage', () => fixture(({ args, readiness, write }) => {
  write('readiness', { ...readiness, parents: { 'plugins/example': { reviewed: ['unit-1', 'unit-1'], pending: ['unit-1'], promotion: integrated } } })
  const result = invoke(args)
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.equal(report.sourceCoverage.reviewedOriginalPackets, 1)
  assert.deepEqual(report.parentReadiness.parents[0].issues, ['duplicate-fragment', 'reviewed-and-pending-fragment', 'integration-claimed-with-pending-fragments', 'integration-claimed-with-original-packets-remaining'])
}))

for (const [name, change, expected] of [
  ['wrong receipt plan', ({ receipt, write }) => write('receipt', { ...receipt, plan: 'other-plan' }), /Receipt belongs to another plan/],
  ['duplicate receipt packet', ({ receipt, write }) => write('receipt', { ...receipt, packets: [...receipt.packets, receipt.packets[0]] }), /Duplicate receipt packet/],
  ['unknown receipt packet', ({ decision, receipt, write }) => write('receipt', { ...receipt, packets: [decision('fragment-not-original', 'reviewed')] }), /Unknown receipt packet/],
  ['wrong snapshot plan', ({ readiness, write }) => write('readiness', { ...readiness, plan: 'other-plan' }), /Readiness snapshot belongs to another plan/],
  ['unknown snapshot parent', ({ readiness, write }) => write('readiness', { ...readiness, parents: { unknown: { reviewed: [], pending: [] } } }), /Unknown readiness parent/],
  ['malformed snapshot', ({ write }) => write('readiness', { basis: 'Fixture', parents: { 'plugins/example': { reviewed: [], pending: 'invalid' } } }), /Cannot read or decode parent readiness snapshot/],
  ['noncanonical packet disposition', ({ receipt, write }) => write('receipt', { ...receipt, packets: [{ ...receipt.packets[0], disposition: 'excluded' }] }), /Cannot read or decode canonical receipt/],
  ['tampered plan', ({ plan, write }) => write('plan', { ...plan, mode: 'advance' }), /Plan integrity mismatch/],
  ['duplicate original plan packet', ({ plan, receipt, write }) => { const { id: _id, ...content } = plan; const next = { ...content, packets: [...content.packets, content.packets[0]] }; const nextId = digest(next); write('plan', { id: nextId, ...next }); write('receipt', { ...receipt, plan: nextId }) }, /Duplicate original plan packet/]
]) {
  test(`refuses ${name}`, () => fixture(context => {
    change(context)
    const result = invoke(context.args)
    assert.equal(result.status, 1)
    assert.match(result.stderr, expected)
    assert.equal(result.stdout, '')
  }))
}

test('flags contradictory integration and promotion even with an empty fragment backlog', () => fixture(({ args, readiness, write }) => {
  write('readiness', { ...readiness, parents: { 'plugins/example': { reviewed: ['unit-1'], pending: [], integration: pendingIntegration, promotion: integrated } } })
  const result = invoke(args)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout).parentReadiness.parents[0].issues, ['conflicting-integration-and-promotion', 'no-pending-fragments-integration-unconfirmed'])
}))

test('requires every explicit input path and refuses missing snapshots', () => fixture(({ args, directory }) => {
  for (const paths of [[], args.slice(0, 2), [...args, 'unexpected']]) {
    const result = invoke(paths)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Usage:/)
    assert.equal(result.stdout, '')
  }
  for (const [index, label] of ['canonical plan', 'canonical receipt', 'parent readiness snapshot'].entries()) {
    const result = invoke(args.map((path, position) => position === index ? join(directory, 'missing.json') : path))
    assert.equal(result.status, 1)
    assert.match(result.stderr, new RegExp(`Cannot read or decode ${label}`))
    assert.equal(result.stdout, '')
  }
}))

test('does not discover or mutate an accepted baseline beside explicit inputs', () => fixture(({ args, directory }) => {
  const baseline = join(directory, 'baseline.json')
  const before = JSON.stringify({ accepted: 'existing-state-must-remain-unchanged' })
  writeFileSync(baseline, before)
  const result = invoke(args)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).baselineAcceptance, 'not-assessed')
  assert.equal(readFileSync(baseline, 'utf8'), before)
}))

test('importing the report has no filesystem or CLI side effects', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(new URL('./closure-report.mjs', import.meta.url).href)})`], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr, '')
})
