import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Schema } from 'effect'
import { Plan } from './model.mjs'

test('initial plan inventories immutable tree without promoting and refuses incomplete receipts', () => {
  const root = mkdtempSync(join(tmpdir(), 'upstream-reconcile-'))
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
  const cli = (...args) => spawnSync(process.execPath, [resolve('scripts/upstream-reconciliation/cli.mjs'), ...args], { encoding: 'utf8' })
  try {
    git('init', '-q')
    git('config', 'user.name', 'Test')
    git('config', 'user.email', 'test@example.org')
    writeFileSync(join(root, 'source.ts'), 'export const example = true')
    git('add', 'source.ts')
    git('commit', '-qm', 'initial')
    const configPath = join(root, 'config.json')
    const output = join(root, 'out')
    const repo = { path: root, ref: 'HEAD' }
    writeFileSync(configPath, JSON.stringify({ repositories: { huly: repo, platform: repo, client: repo }, output }))
    const result = cli('init', configPath)
    assert.equal(result.status, 0, result.stderr)
    const planPath = JSON.parse(result.stdout).plan
    const plan = JSON.parse(readFileSync(planPath))
    assert.equal(plan.snapshots.length, Object.keys({ huly: repo, platform: repo, client: repo }).length)
    assert.equal(plan.snapshots[0].files[0].path, 'source.ts')
    assert.equal(existsSync(join(output, 'baseline.json')), false)
    const progress = cli('status', configPath, planPath)
    assert.equal(progress.status, 0, progress.stderr)
    assert.equal(JSON.parse(progress.stdout).pending, plan.packets.length)
    const receipt = join(root, 'receipt.json')
    writeFileSync(receipt, JSON.stringify({ plan: plan.id, capabilities: [], packets: [] }))
    assert.equal(cli('accept', configPath, planPath, receipt).status, 1)
    assert.equal(cli('advance', configPath).status, 1)
    git('rm', 'source.ts')
    writeFileSync(join(root, 'replacement.ts'), 'export const other = true')
    git('add', 'replacement.ts')
    git('commit', '-qm', 'replace')
    const previewResult = cli('preview', configPath, planPath)
    assert.equal(previewResult.status, 0, previewResult.stderr)
    const previewPath = JSON.parse(previewResult.stdout).plan
    const preview = JSON.parse(readFileSync(previewPath))
    assert.equal(preview.mode, 'preview')
    assert.deepEqual(new Set(preview.packets.flatMap(packet => packet.changes.map(change => change.kind))), new Set(['added', 'removed']))
    assert.equal(cli('accept', configPath, previewPath, receipt).status, 1)
    assert.equal(cli('preview', configPath, previewPath).status, 0)
    const noChange = JSON.parse(cli('preview', configPath, previewPath).stdout)
    assert.equal(noChange.packets, 0)
    const invalidConfig = join(root, 'invalid.json')
    writeFileSync(invalidConfig, JSON.stringify({ repositories: { huly: { path: root, ref: 'missing-ref' }, platform: repo, client: repo }, output }))
    assert.equal(cli('init', invalidConfig).status, 1)
    assert.equal(existsSync(join(output, 'baseline.json')), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('accepted state carries capability gaps through changed and unchanged advances', () => {
  const root = mkdtempSync(join(tmpdir(), 'reconcile-lifecycle-'))
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
  const cli = (...args) => spawnSync(process.execPath, [resolve('scripts/upstream-reconciliation/cli.mjs'), ...args], { encoding: 'utf8' })
  try {
    git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.org')
    writeFileSync(join(root, 'feature.ts'), 'export const feature = true')
    git('add', 'feature.ts'); git('commit', '-qm', 'feature')
    const output = join(root, 'out'); const config = join(root, 'config.json'); const repo = { path: root, ref: 'HEAD' }
    writeFileSync(config, JSON.stringify({ repositories: { huly: repo, platform: repo, client: repo }, output }))
    const evidence = join(root, 'evidence.md'); writeFileSync(evidence, 'Fixture source inspected; no live product certification.')
    const receiptPath = join(root, 'receipt.json')
    const prepare = mode => {
      const result = cli(mode, config); assert.equal(result.status, 0, result.stderr)
      const path = JSON.parse(result.stdout).plan
      return { path, plan: JSON.parse(readFileSync(path)) }
    }
    const capability = plan => ({ id: 'fixture-feature', behavior: 'Fixture feature export', references: [{ repository: 'platform', path: 'feature.ts', commit: plan.snapshots.find(source => source.name === 'platform').commit }], support: { huly: 'supported', platform: 'supported', client: 'absent' }, verification: 'pending', evidence: [evidence], rationale: 'Known client gap retained, source-reviewed only.' })
    const receipt = (plan, caps) => ({ plan: plan.id, capabilities: caps, packets: plan.packets.map(packet => ({ id: packet.id, disposition: 'reviewed', evidence: [evidence], capabilities: caps.map(cap => cap.id), rationale: 'Fixture module reviewed including dependency scope.' })) })
    const initial = prepare('init'); const cap = capability(initial.plan)
    writeFileSync(receiptPath, JSON.stringify(receipt(initial.plan, [{ ...cap, support: { ...cap.support, huly: 'unresolved' } }])))
    assert.equal(cli('accept', config, initial.path, receiptPath).status, 1)
    assert.equal(existsSync(join(output, 'baseline.json')), false)
    writeFileSync(receiptPath, JSON.stringify(receipt(initial.plan, [cap])))
    const accepted = cli('accept', config, initial.path, receiptPath); assert.equal(accepted.status, 0, accepted.stderr)
    assert.equal(JSON.parse(readFileSync(join(output, 'baseline.json'))).receipt.capabilities[0].id, cap.id)
    assert.equal(cli('accept', config, initial.path, receiptPath).status, 1)
    writeFileSync(join(root, 'feature.ts'), 'export const feature = false')
    git('add', 'feature.ts'); git('commit', '-qm', 'change')
    const next = prepare('advance')
    const context = JSON.parse(readFileSync(join(output, `${next.plan.id}.review-context.json`)))
    assert.deepEqual(context.invalidated, [cap.id])
    writeFileSync(receiptPath, JSON.stringify(receipt(next.plan, [])))
    assert.equal(cli('accept', config, next.path, receiptPath).status, 1)
    writeFileSync(receiptPath, JSON.stringify(receipt(next.plan, [capability(next.plan)])))
    const second = cli('accept', config, next.path, receiptPath); assert.equal(second.status, 0, second.stderr)
    const removedCapability = capability(next.plan)
    git('rm', 'feature.ts'); git('commit', '-qm', 'remove')
    const removal = prepare('advance')
    writeFileSync(receiptPath, JSON.stringify(receipt(removal.plan, [removedCapability])))
    const removalAccepted = cli('accept', config, removal.path, receiptPath); assert.equal(removalAccepted.status, 0, removalAccepted.stderr)
    writeFileSync(join(root, 'other.ts'), 'export const other = true')
    git('add', 'other.ts'); git('commit', '-qm', 'unrelated')
    const later = prepare('advance')
    writeFileSync(receiptPath, JSON.stringify(receipt(later.plan, [removedCapability])))
    const laterAccepted = cli('accept', config, later.path, receiptPath); assert.equal(laterAccepted.status, 0, laterAccepted.stderr)
    const unchanged = prepare('advance'); assert.equal(unchanged.plan.packets.length, 0)
    writeFileSync(receiptPath, JSON.stringify(receipt(unchanged.plan, [removedCapability])))
    const third = cli('accept', config, unchanged.path, receiptPath); assert.equal(third.status, 0, third.stderr)
    assert.equal(JSON.parse(readFileSync(join(output, 'baseline.json'))).receipt.capabilities[0].support.client, 'absent')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('advance and check refuse a tampered accepted baseline without changing it', () => {
  const root = mkdtempSync(join(tmpdir(), 'reconcile-tampered-baseline-'))
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
  const cli = (...args) => spawnSync(process.execPath, [resolve('scripts/upstream-reconciliation/cli.mjs'), ...args], { encoding: 'utf8' })
  try {
    git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.org')
    writeFileSync(join(root, 'source.ts'), 'export const example = true')
    git('add', 'source.ts'); git('commit', '-qm', 'initial')
    const output = join(root, 'out'); const config = join(root, 'config.json'); const repo = { path: root, ref: 'HEAD' }
    writeFileSync(config, JSON.stringify({ repositories: { huly: repo, platform: repo, client: repo }, output }))
    const prepared = cli('init', config)
    assert.equal(prepared.status, 0, prepared.stderr)
    const planPath = JSON.parse(prepared.stdout).plan
    const plan = JSON.parse(readFileSync(planPath))
    const evidence = join(root, 'evidence.md'); writeFileSync(evidence, 'Pinned source reviewed.')
    const receiptPath = join(root, 'receipt.json')
    writeFileSync(receiptPath, JSON.stringify({
      plan: plan.id,
      capabilities: [],
      packets: plan.packets.map(packet => ({ id: packet.id, disposition: 'reviewed', evidence: [evidence], capabilities: [], rationale: 'Fixture source packet reviewed.' }))
    }))
    const accepted = cli('accept', config, planPath, receiptPath)
    assert.equal(accepted.status, 0, accepted.stderr)
    const baselinePath = join(output, 'baseline.json')
    const baseline = JSON.parse(readFileSync(baselinePath))
    baseline.plan.packets = []
    const tampered = JSON.stringify(baseline, null, 2) + '\n'
    writeFileSync(baselinePath, tampered)

    const advance = cli('advance', config)
    assert.equal(advance.status, 1)
    assert.match(advance.stderr, /Plan integrity mismatch/)
    assert.equal(readFileSync(baselinePath, 'utf8'), tampered)

    const check = cli('check', config, planPath, receiptPath)
    assert.equal(check.status, 1)
    assert.match(check.stderr, /Plan integrity mismatch/)
    assert.equal(readFileSync(baselinePath, 'utf8'), tampered)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('pinned plan verifies at a relocated checkout path without changing source identity', () => {
  const root = mkdtempSync(join(tmpdir(), 'reconcile-relocated-'))
  const source = join(root, 'source'); const relocated = join(root, 'relocated'); const output = join(root, 'out')
  const git = (directory, ...args) => execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim()
  const cli = (...args) => spawnSync(process.execPath, [resolve('scripts/upstream-reconciliation/cli.mjs'), ...args], { encoding: 'utf8' })
  try {
    execFileSync('git', ['init', '-q', source])
    git(source, 'config', 'user.name', 'Test'); git(source, 'config', 'user.email', 'test@example.org')
    writeFileSync(join(source, 'source.ts'), 'export const example = true')
    git(source, 'add', 'source.ts'); git(source, 'commit', '-qm', 'initial')
    const sourceRepo = { path: source, ref: 'HEAD' }
    const initialConfig = join(root, 'initial.json')
    writeFileSync(initialConfig, JSON.stringify({ repositories: { huly: sourceRepo, platform: sourceRepo, client: sourceRepo }, output }))
    const initial = cli('init', initialConfig)
    assert.equal(initial.status, 0, initial.stderr)
    const planPath = JSON.parse(initial.stdout).plan
    const originalPlan = JSON.parse(readFileSync(planPath))
    execFileSync('git', ['clone', '--quiet', '--no-hardlinks', source, relocated])
    const relocatedRepo = { path: relocated, ref: 'HEAD' }
    const relocatedConfig = join(root, 'relocated.json')
    writeFileSync(relocatedConfig, JSON.stringify({ repositories: { huly: relocatedRepo, platform: relocatedRepo, client: relocatedRepo }, output }))
    const status = cli('status', relocatedConfig, planPath)
    assert.equal(status.status, 0, status.stderr)
    assert.equal(JSON.parse(status.stdout).pending, originalPlan.packets.length)
    const relocatedPlan = JSON.parse(readFileSync(planPath))
    assert.equal(relocatedPlan.id, originalPlan.id)
    assert.deepEqual(relocatedPlan.snapshots.map(snapshot => snapshot.commit), originalPlan.snapshots.map(snapshot => snapshot.commit))
    assert.notEqual(relocatedPlan.snapshots[0].path, relocated)
    git(relocated, 'config', 'user.name', 'Test'); git(relocated, 'config', 'user.email', 'test@example.org')
    writeFileSync(join(relocated, 'source.ts'), 'export const example = false')
    git(relocated, 'add', 'source.ts'); git(relocated, 'commit', '-qm', 'changed tree')
    const changed = cli('status', relocatedConfig, planPath)
    assert.equal(changed.status, 1)
    assert.match(changed.stderr, /Configuration does not match pinned plan/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})


test('plan boundary rejects unknown repository names, change kinds and modes', () => {
  const source = { name: 'huly', path: '/fixture', commit: 'commit', files: [] }
  const change = { path: 'feature.ts', kind: 'added' }
  const packet = { id: 'packet', repository: 'huly', module: 'feature.ts', changes: [change] }
  const plan = { id: 'plan', mode: 'init', base: null, snapshots: [source], packets: [packet] }
  const decode = Schema.decodeUnknownSync(Plan)
  assert.doesNotThrow(() => decode(plan))
  const invalid = [
    { ...plan, mode: 'accidental-accept' },
    { ...plan, snapshots: [{ ...source, name: 'unknown-product' }] },
    { ...plan, packets: [{ ...packet, repository: 'unknown-product' }] },
    { ...plan, packets: [{ ...packet, changes: [{ ...change, kind: 'renamed-without-review' }] }] }
  ]
  for (const candidate of invalid) assert.throws(() => decode(candidate))
})
