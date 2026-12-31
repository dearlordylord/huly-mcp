import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { Schema } from "effect"
import { baselineSourcePlugin } from "./baseline-source.mjs"
import { encodePairedReport } from "./paired-report.mjs"
import { packageVersions } from "./provenance.mjs"
import { pairOrder, spread, TaskManifest, WorkerReport } from "./paired-tasks.mjs"

const digest = bytes => createHash("sha256").update(bytes).digest("hex")
const git = (root, args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim()
const treeFiles = async (root, directory) => {
  const entries = await readdir(path.join(root, directory), { withFileTypes: true })
  return (await Promise.all(entries.sort((a, b) => a.name.localeCompare(b.name)).map(entry => entry.isDirectory()
    ? treeFiles(root, path.join(directory, entry.name))
    : [path.join(directory, entry.name)]))).flat()
}
const hashes = async (root, files) => Object.fromEntries(await Promise.all(files.toSorted().map(async file => [file, digest(await readFile(path.join(root, file)))])))
const sourceFiles = async root => [...await treeFiles(root, "src"), ...await treeFiles(root, "packages/huly-cli/src"), "packages/huly-cli/package.json", "package.json", "pnpm-lock.yaml"]
const sourceDigests = values => Object.entries(values).map(([path, sha256]) => ({ path, sha256 }))
export const sourceSnapshot = async root => ({
  sourceRevision: git(root, ["rev-parse", "HEAD"]),
  sourceFiles: sourceDigests(await hashes(root, await sourceFiles(root))),
  status: git(root, ["status", "--porcelain", "--", "src", "packages/huly-cli", "package.json", "pnpm-lock.yaml"])
})

export const runPairs = async ({ root, baselineRoot, manifestPath, output, repetitions = 5, timeoutMs = 120_000, baselineRevision, observer = {} }) => {
  assert.ok(Number.isInteger(repetitions) && repetitions >= 5, "at least five paired repetitions required")
  assert.ok(Number.isInteger(timeoutMs) && timeoutMs > 0, "finite positive worker timeout required")
  assert.notEqual(path.resolve(root), path.resolve(baselineRoot), "baseline must be a separate read-only source tree")
  const manifestSource = await readFile(manifestPath, "utf8")
  const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(observer.manifestSchema ?? TaskManifest))(manifestSource)
  const taskKeys = manifest.tasks.map(task => JSON.stringify([task.task, task.profile]))
  assert.equal(new Set(taskKeys).size, taskKeys.length, "duplicate manifest task/profile")
  const baselineSource = async () => {
    if (baselineRevision === undefined) return sourceSnapshot(baselineRoot)
    assert.match(baselineRevision, /^[a-f0-9]{40}$/, "full baseline source SHA required")
    const files = git(root, ["ls-tree", "-r", "--name-only", baselineRevision, "src", "packages/huly-cli/src", "packages/huly-cli/package.json", "package.json", "pnpm-lock.yaml"]).split("\n")
    const actual = await hashes(baselineRoot, await sourceFiles(baselineRoot))
    const expected = Object.fromEntries(files.map(file => [file, digest(execFileSync("git", ["-C", root, "show", `${baselineRevision}:${file}`]))]))
    assert.deepEqual(actual, expected, "observational baseline must exactly match recorded Git source objects")
    return { sourceRevision: baselineRevision, sourceFiles: sourceDigests(actual), status: "", evidence: "read-only observational source snapshot verified against Git objects" }
  }
  const baseline = await baselineSource()
  assert.equal(baseline.status, "", "baseline source must be clean")
  const candidate = await sourceSnapshot(root)
  const harnessFiles = (await treeFiles(root, "scripts/mcp-benchmark")).filter(file => file.endsWith(".mjs"))
  const controls = ["test/fixtures/mcp-benchmark/corpus-v1.json", "test/fixtures/mcp-benchmark/expectations-v1.json", "test/fixtures/mcp-benchmark/baseline-v1.json"]
  const controlHashes = await hashes(root, controls)
  assert.deepEqual(await hashes(baselineRoot, controls), controlHashes, "frozen baseline controls must match exactly")
  const harnessHashes = await hashes(root, harnessFiles)
  const observerProvenance = await observer.provenanceSnapshot?.() ?? {}
  const directory = await mkdtemp(path.join(root, "scripts/mcp-benchmark/.paired-"))
  const report = {
    version: 2,
    advisory: observer.advisory ?? "Offline injected-fixture HTTP handler through complete body receipt, including server request parsing and response encoding. Observer-side parsing/validation, tokenization, runtime construction, imports and bundling excluded. Not production latency or billed savings. Simulated client profiles, not real sessions.",
    provenance: { baseline, candidate, harnessHashes, controlHashes, manifestSha256: digest(manifestSource), packageVersions: await packageVersions(), node: process.versions.node, platform: process.platform, arch: process.arch, ...observerProvenance },
    repetitions, accepted: false, pairs: [], failures: [], summaries: []
  }
  try {
    const bundles = {}
    for (const side of ["baseline", "candidate"]) {
      const outfile = path.join(directory, `${side}.cjs`)
      await build({ entryPoints: [path.join(root, observer.workerEntry ?? "scripts/mcp-benchmark/paired-worker.mjs")], outfile, bundle: true, platform: "node", format: "cjs", external: ["ws", "@napi-rs/keyring", "dbus-next"], nodePaths: [path.join(root, "node_modules")],
        plugins: side === "candidate" ? [] : [baselineSourcePlugin({ root, baselineRoot })]
      })
      bundles[side] = { path: outfile, sha256: digest(await readFile(outfile)) }
    }
    report.provenance.bundles = Object.fromEntries(Object.entries(bundles).map(([side, bundle]) => [side, bundle.sha256]))
    for (let repetition = 0; repetition < repetitions; repetition++) {
      const pair = { repetition, order: pairOrder(repetition), observations: [] }
      report.pairs.push(pair)
      for (const side of pair.order) {
        const child = spawnSync(process.execPath, [bundles[side].path, path.resolve(manifestPath), side], { cwd: root, encoding: "utf8", maxBuffer: 40_000_000, timeout: timeoutMs, killSignal: "SIGKILL" })
        if (child.status !== 0) {
          report.failures.push({ repetition, side, status: child.status, signal: child.signal, error: child.error?.message ?? "worker failure", stderr: child.stderr })
          continue
        }
        const observation = Schema.decodeUnknownSync(Schema.fromJsonString(observer.workerSchema ?? WorkerReport))(child.stdout)
        assert.equal(observation.side, side, "worker side mismatch")
        assert.deepEqual(observation.tasks.map(task => JSON.stringify([task.task, task.profile])), taskKeys, "worker task inventory mismatch")
        pair.observations.push(observation)
        for (const task of observation.tasks.filter(task => !task.verified)) report.failures.push({ repetition, side, task: task.task, error: task.error })
      }
    }
    for (const task of manifest.tasks) {
      for (const side of ["baseline", "candidate"]) {
        const observations = report.pairs.flatMap(pair => pair.observations.filter(observation => observation.side === side).flatMap(observation => observation.tasks.filter(result => result.verified && result.task === task.task && result.profile === task.profile)))
        const samples = observations.map(observation => observation.timing.reduce((total, sample) => total + Number(sample.elapsedNanos) / 1e6, 0))
        if (samples.length > 0) report.summaries.push({ task: task.task, profile: task.profile, side, unit: "milliseconds", ...spread(samples) })
      }
    }
    assert.deepEqual(await baselineSource(), baseline, "baseline source changed during observations")
    assert.deepEqual(await hashes(baselineRoot, controls), controlHashes, "baseline controls changed")
    assert.deepEqual(await hashes(root, harnessFiles), harnessHashes, "harness changed during observations")
    assert.deepEqual(await sourceSnapshot(root), candidate, "candidate source changed during observations")
    assert.deepEqual(await packageVersions(), report.provenance.packageVersions, "package versions changed during observations")
    assert.deepEqual(await observer.provenanceSnapshot?.() ?? {}, observerProvenance, "observer/tokenizer provenance changed during observations")
    for (const bundle of Object.values(bundles)) assert.equal(digest(await readFile(bundle.path)), bundle.sha256, "worker bundle changed during observations")
    assert.equal(report.failures.length, 0, "paired workers failed; inspect retained failure evidence")
    assert.equal(digest(await readFile(manifestPath)), digest(manifestSource), "task manifest changed during observations")
    assert.deepEqual(await hashes(root, controls), controlHashes, "candidate controls changed")
    report.accepted = true
    return report
  } catch (error) {
    report.failures.push({ error: error.stack ?? String(error), phase: "paired driver" })
    throw error
  } finally {
    try {
      await writeFile(output, (observer.encodeReport ?? encodePairedReport)(report) + "\n")
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flags = process.argv.slice(2)
  assert.ok(flags.every(flag => /^--(baseline-root|manifest|output|repetitions|timeout-ms|baseline-revision)=.+$/.test(flag)), "Usage: bench:mcp:paired --baseline-root=path --manifest=path --output=path [--repetitions=5] [--timeout-ms=120000]")
  const value = name => flags.find(flag => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const baselineRoot = value("baseline-root")
  const manifestPath = value("manifest")
  const output = value("output")
  assert.ok(baselineRoot && manifestPath && output, "baseline-root, manifest and output required")
  await runPairs({ root: process.cwd(), baselineRoot: path.resolve(baselineRoot), manifestPath, output, repetitions: Number(value("repetitions") ?? 5), timeoutMs: Number(value("timeout-ms") ?? 120000), baselineRevision: value("baseline-revision") })
}
