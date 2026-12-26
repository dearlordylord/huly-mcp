import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { Schema } from 'effect'
import { Config, Plan, Receipt, State } from './model.mjs'

const root = process.cwd()
const [configPath, packagePath = 'docs/verification/upstream-reconciliation/baseline-v4'] = process.argv.slice(2)
if (!configPath) throw new Error('Usage: node scripts/upstream-reconciliation/portable-check.mjs CONFIG [PACKAGE_DIRECTORY]')
const EvidenceEntry = Schema.Struct({ originalPath: Schema.String, originalSha256: Schema.String, originalBytes: Schema.Number, packagedSha256: Schema.String, packagedBytes: Schema.Number, object: Schema.String, anchor: Schema.String, redacted: Schema.Boolean })
const Manifest = Schema.Struct({ schema: Schema.String, sourceBaselineSha256: Schema.String, capabilities: Schema.Number, packets: Schema.Number, uniqueOriginalPaths: Schema.Number, uniqueObjects: Schema.Number, sourceBytes: Schema.Number, redactions: Schema.Number, portableBaselineSha256: Schema.String })
const ReferenceMap = Schema.Struct({ schema: Schema.String, originalBaseline: Schema.String, originalBaselineSha256: Schema.String, portableBaselineSha256: Schema.String, references: Schema.Array(EvidenceEntry), redactions: Schema.Array(Schema.Unknown) })
const decode = Schema.decodeUnknownSync
const pkg = resolve(root, packagePath)
const manifest = decode(Manifest)(JSON.parse(readFileSync(join(pkg, 'manifest.json'), 'utf8')))
const refs = decode(ReferenceMap)(JSON.parse(readFileSync(join(pkg, 'reference-map.json'), 'utf8')))
const stateBytes = gunzipSync(readFileSync(join(pkg, 'portable-baseline.json.gz')))
const baseline = decode(State)(JSON.parse(stateBytes.toString('utf8')))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
if (hash(stateBytes) !== manifest.portableBaselineSha256 || hash(stateBytes) !== refs.portableBaselineSha256) throw new Error('Portable baseline hash mismatch')
if (baseline.receipt.capabilities.length !== manifest.capabilities || baseline.receipt.packets.length !== manifest.packets) throw new Error('Portable baseline counts do not match manifest')
const verified = new Map()
for (const entry of refs.references) {
  const objectPath = resolve(pkg, entry.object)
  const objectRelative = relative(pkg, objectPath)
  if (objectRelative.startsWith('..' + sep) || objectRelative === '..') throw new Error(`Evidence object escapes package: ${entry.object}`)
  if (!statSync(objectPath).isFile()) throw new Error(`Evidence object missing: ${entry.object}`)
  let digest = verified.get(objectPath)
  if (digest === undefined) {
    digest = hash(gunzipSync(readFileSync(objectPath)))
    verified.set(objectPath, digest)
  }
  if (digest !== entry.packagedSha256) throw new Error(`Evidence object hash mismatch: ${entry.object}`)
}
const receiptEvidence = [...baseline.receipt.capabilities.flatMap(capability => capability.evidence), ...baseline.receipt.packets.flatMap(packet => packet.evidence)]
for (const evidence of receiptEvidence) {
  const evidencePath = resolve(root, evidence)
  if (!evidencePath.startsWith(root + sep) || !statSync(evidencePath).isFile()) throw new Error(`Nonportable or missing evidence path: ${evidence}`)
}
const config = decode(Config)(JSON.parse(readFileSync(resolve(configPath), 'utf8')))
const temp = mkdtempSync(join(tmpdir(), 'upstream-portable-check-'))
const cli = (...args) => spawnSync(process.execPath, [resolve(root, 'scripts/upstream-reconciliation/cli.mjs'), ...args], { encoding: 'utf8' })
const run = (command, ...args) => {
  const result = cli(command, ...args)
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr}`)
  return JSON.parse(result.stdout)
}
try {
  writeFileSync(join(temp, 'baseline.json'), stateBytes)
  const tempConfig = join(temp, 'config.json')
  writeFileSync(tempConfig, JSON.stringify({ repositories: config.repositories, output: temp }))
  const prepared = decode(Schema.Struct({ plan: Schema.String, packets: Schema.Number, baselinePromoted: Schema.Boolean, semanticBaselineAccepted: Schema.Boolean, dependencyReview: Schema.String }))(run('advance', tempConfig))
  if (prepared.packets !== 0 || prepared.semanticBaselineAccepted !== true) throw new Error('Expected unchanged-head advance with zero packets')
  const plan = decode(Plan)(JSON.parse(readFileSync(prepared.plan, 'utf8')))
  const receiptPath = join(temp, 'receipt.json')
  const candidate = decode(Receipt)({ plan: plan.id, capabilities: baseline.receipt.capabilities, packets: [] })
  writeFileSync(receiptPath, JSON.stringify(candidate))
  const checked = run('check', tempConfig, prepared.plan, receiptPath)
  if (checked.baselinePromoted !== false || checked.reviewedPackets !== 0) throw new Error('No-op check did not preserve expected result')
  const accepted = run('accept', tempConfig, prepared.plan, receiptPath)
  if (accepted.baselinePromoted !== true || accepted.reviewedPackets !== 0) throw new Error('No-op accept did not promote the isolated candidate')
  const finalState = decode(State)(JSON.parse(readFileSync(join(temp, 'baseline.json'), 'utf8')))
  if (finalState.receipt.capabilities.length !== baseline.receipt.capabilities.length) throw new Error('No-op accept changed capability count')
  process.stdout.write(JSON.stringify({ result: 'pass', capabilities: baseline.receipt.capabilities.length, priorPackets: baseline.receipt.packets.length, newPackets: prepared.packets, checkedPackets: checked.reviewedPackets, acceptedPackets: accepted.reviewedPackets, evidenceObjects: verified.size, pinnedCommits: baseline.plan.snapshots.map(source => ({ name: source.name, commit: source.commit })) }) + '\n')
} finally { rmSync(temp, { recursive: true, force: true }) }
