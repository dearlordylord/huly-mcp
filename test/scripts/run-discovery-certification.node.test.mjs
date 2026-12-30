import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import { discoverySuites, discoveryPreparation, runDiscoveryCertification } from '../../scripts/run-discovery-certification.mjs'
import { realTime, movementTransportInputs, fingerprintSuite, parseArguments } from '../../scripts/run-movement-certification.mjs'

test('discovery campaign runs only its approved inventory after quality preparation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'discovery-certification-'))
  try {
    await mkdir(path.join(root, 'scripts'))
    await mkdir(path.join(root, 'packages/huly-cli'), { recursive: true })
    for (const file of ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'packages/huly-cli/package.json']) await writeFile(path.join(root, file), '{}')
    for (const file of movementTransportInputs) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true })
      await writeFile(path.join(root, file), 'transport fixture')
    }
    await writeFile(path.join(root, discoveryPreparation), '#!/bin/bash\nif [[ -z "${MOVEMENT_VERIFIED_QUALITY_RECEIPT:-}" ]]; then echo quality >> order; fi\n')
    for (const suite of discoverySuites) await writeFile(path.join(root, `scripts/integration_test_${suite}.sh`), `#!/bin/bash\necho ${suite} >> order\n`)
    execFileSync('git', ['init', '-q', root])
    execFileSync('git', ['add', '.'], { cwd: root })
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture'], { cwd: root })
    const options = { root, stateDir: path.join(root, '.evidence'), perSuiteTimeoutMs: 10_000, time: realTime, environment: { NODE_OPTIONS: '', HULY_PROFILE: '' } }
    const prepared = await runDiscoveryCertification({ ...options, mode: 'prepare' })
    assert.deepEqual(prepared, { exit: 0, expired: false, status: 'prepared-not-qualified', plan: discoverySuites.map(suite => ({ suite, status: 'pending' })) })
    assert.equal(await readFile(path.join(root, 'order'), 'utf8'), 'quality\n')
    await assert.rejects(readFile(path.join(options.stateDir, 'receipts.jsonl')), { code: 'ENOENT' })
    const qualities = await readFile(path.join(options.stateDir, 'quality-receipts.jsonl'), 'utf8')
    assert.equal(qualities.trim().split('\n').length, 1)
    // The real preparer verifies a scoped grant instead of repeating check-all.
    await writeFile(path.join(root, 'order'), '')
    const environment = { ...options.environment, ISSUE_STATE_PROJECT: 'private-state-project', ISSUE_STATE_ASSIGNEE: 'private-assignee', ISSUE_COMPACT_PROJECT: 'private-compact-project', ISSUE_COMPACT_MOVED_ID: 'private-moved-id' }
    const result = await runDiscoveryCertification({ ...options, environment, mode: 'run' })
    assert.equal(result.exit, 0)
    assert.deepEqual((await readFile(path.join(root, 'order'), 'utf8')).trim().split('\n'), discoverySuites)
    assert.equal(await readFile(path.join(options.stateDir, 'quality-receipts.jsonl'), 'utf8'), qualities)
    assert.equal(result.plan.length, 5)
    assert.equal(discoverySuites.includes('issue_move'), false)
    const initial = await fingerprintSuite(root, discoverySuites[0], discoveryPreparation, true, environment)
    for (const selector of ['ISSUE_STATE_PROJECT', 'ISSUE_STATE_ASSIGNEE', 'ISSUE_COMPACT_PROJECT', 'ISSUE_COMPACT_MOVED_ID']) {
      const changed = await fingerprintSuite(root, discoverySuites[0], discoveryPreparation, true, { ...environment, [selector]: 'private-fixture-value' })
      assert.notEqual(changed.environmentFingerprint, initial.environmentFingerprint, selector)
      assert.notEqual(changed.fingerprint, initial.fingerprint, selector)
      const plan = await runDiscoveryCertification({ ...options, mode: 'plan', environment: { ...environment, [selector]: 'private-fixture-value' } })
      assert.ok(plan.plan.every(step => step.status === 'pending'), selector)
      assert.equal(JSON.stringify(changed).includes('private-fixture-value'), false)
    }
    await rm(path.join(root, 'order'))
    await writeFile(path.join(root, discoveryPreparation), '#!/bin/bash\nexit 7\n')
    const failed = await runDiscoveryCertification({ root, stateDir: path.join(root, '.failure-evidence'), mode: 'prepare', perSuiteTimeoutMs: 10_000, time: realTime, environment: options.environment })
    assert.equal(failed.exit, 7)
    await assert.rejects(readFile(path.join(root, 'order'), 'utf8'), { code: 'ENOENT' })
    const blocked = await runDiscoveryCertification({ ...options, stateDir: path.join(root, '.failure-evidence'), mode: 'run' })
    assert.equal(blocked.quality, 'blocked')
    await assert.rejects(readFile(path.join(root, '.failure-evidence/receipts.jsonl')), { code: 'ENOENT' })

  } finally { await rm(root, { recursive: true, force: true }) }
})

test('only discovery admits preparation mode and rejects conflicting modes', () => {
  const policy = ['--per-suite-timeout-ms', '10000']
  assert.equal(parseArguments(['--prepare-only', ...policy], { prepareOnly: true }).mode, 'prepare')
  assert.throws(() => parseArguments(['--prepare-only', ...policy]), /Invalid/)
  for (const flag of ['--run', '--plan']) assert.throws(() => parseArguments(['--prepare-only', flag, ...policy], { prepareOnly: true }), /Choose exactly one/)
  assert.throws(() => parseArguments(['--prepare-only'], { prepareOnly: true }), /Choose exactly one of --deadline/)
  assert.throws(() => execFileSync(process.execPath, ['scripts/run-discovery-certification.mjs', '--prepare-only', ...policy, '--prepare', 'other.sh'], { stdio: 'pipe' }), /Discovery certification owns its check-all preparation/)

})
