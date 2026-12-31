import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArguments, runCertification } from './run-movement-certification.mjs'

export const discoverySuites = ['search_discovery', 'issue_state', 'issue_compact', 'issue_context', 'tool_scope']
export const discoveryPreparation = 'scripts/prepare-discovery-certification.sh'
export const runDiscoveryCertification = options => runCertification({
  ...options,
  prepare: discoveryPreparation,
  suiteInventory: discoverySuites
})

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options = parseArguments(process.argv.slice(2), { prepareOnly: true })
  if (options.prepare !== undefined) throw new Error('Discovery certification owns its check-all preparation')
  const root = process.cwd()
  const result = await runDiscoveryCertification({ ...options, root, stateDir: options.stateDir ?? path.join(root, '.discovery-certification') })
  process.stdout.write(JSON.stringify(result) + '\n')
  process.exitCode = result.exit
}
