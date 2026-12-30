import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import { discoverySuites, discoveryPreparation, runDiscoveryCertification } from '../../scripts/run-discovery-certification.mjs'
import { realTime, movementTransportInputs } from '../../scripts/run-movement-certification.mjs'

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
    await writeFile(path.join(root, discoveryPreparation), '#!/bin/bash\necho quality >> order\n')
    for (const suite of discoverySuites) await writeFile(path.join(root, `scripts/integration_test_${suite}.sh`), `#!/bin/bash\necho ${suite} >> order\n`)
    execFileSync('git', ['init', '-q', root])
    execFileSync('git', ['add', '.'], { cwd: root })
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture'], { cwd: root })
    const result = await runDiscoveryCertification({ root, stateDir: path.join(root, '.evidence'), mode: 'run', perSuiteTimeoutMs: 10_000, time: realTime })
    assert.equal(result.exit, 0)
    assert.deepEqual((await readFile(path.join(root, 'order'), 'utf8')).trim().split('\n'), ['quality', ...discoverySuites])
    assert.equal(discoverySuites.includes('issue_move'), false)
    await rm(path.join(root, 'order'))
    await writeFile(path.join(root, discoveryPreparation), '#!/bin/bash\nexit 7\n')
    const failed = await runDiscoveryCertification({ root, stateDir: path.join(root, '.failure-evidence'), mode: 'run', perSuiteTimeoutMs: 10_000, time: realTime })
    assert.equal(failed.exit, 7)
    await assert.rejects(readFile(path.join(root, 'order'), 'utf8'), { code: 'ENOENT' })
  } finally { await rm(root, { recursive: true, force: true }) }
})
