import assert from "node:assert/strict"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readFile } from "node:fs/promises"
import { CliManifest, CliWorkerReport, encodeCliPairedReport } from "./cli-contracts.mjs"
import { hash, tokenizerProvenance } from "./measure.mjs"
import { runPairs } from "./paired.mjs"

export const runCliPairs = options => runPairs({ ...options, observer: {
  manifestSchema: CliManifest,
  workerSchema: CliWorkerReport,
  encodeReport: encodeCliPairedReport,
  workerEntry: "scripts/mcp-benchmark/cli-worker-entry.mjs",
  provenanceSnapshot: async () => ({ tokenizer: tokenizerProvenance, encodingModuleSha256: hash(await readFile(new URL(import.meta.resolve("js-tiktoken/ranks/o200k_base")))) }),
  advisory: "Offline production CLI argument parse, real shared operation execution, production rendering and all captured stdout writes only. Runtime/service construction, imports, bundling, fact/JSON verification, tokenization, process startup and live network excluded. Production non-TTY presentation (no color, default width 100). Argv bytes/tokens mean JSON-serialized argv UTF-8; stdout bytes/tokens mean exact emitted UTF-8. Token estimates are not billed tokens. Human projection differences are unscored for full-body savings. Timing is advisory, not production latency. CLI MCP discovery/schema exchange is not applicable."
} })

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flags = process.argv.slice(2)
  assert.ok(flags.every(flag => /^--(baseline-root|manifest|output|repetitions|timeout-ms|baseline-revision)=.+$/.test(flag)), "Usage: bench:cli:paired --baseline-root=path --output=path [--manifest=path] [--repetitions=5] [--timeout-ms=120000] [--baseline-revision=SHA]")
  const value = name => flags.find(flag => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const baselineRoot = value("baseline-root")
  const output = value("output")
  assert.ok(baselineRoot && output, "baseline-root and output required")
  await runCliPairs({ root: process.cwd(), baselineRoot: path.resolve(baselineRoot), manifestPath: value("manifest") ?? "test/fixtures/mcp-benchmark/cli-paired-tasks-v1.json", output, repetitions: Number(value("repetitions") ?? 5), timeoutMs: Number(value("timeout-ms") ?? 120000), baselineRevision: value("baseline-revision") })
}
