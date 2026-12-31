import assert from "node:assert/strict"
import { Console as NodeConsole } from "node:console"
import { Writable } from "node:stream"
import { Console, Context, Effect, Layer, Logger, Schema } from "effect"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Tiktoken } from "js-tiktoken/lite"
import ranks from "js-tiktoken/ranks/o200k_base"
import { cliCommandCatalog } from "../../packages/huly-cli/src/catalog.js"
import { parseCliCommandLine } from "../../packages/huly-cli/src/cli-options.js"
import { buildCliInvocation } from "../../packages/huly-cli/src/input.js"
import { renderOperationResult, renderOptionsForTerminal } from "../../packages/huly-cli/src/render.js"
import { runCliToolWithPorts } from "../../packages/huly-cli/src/runner.js"
import { HulyClient } from "../../src/huly/client.js"
import { HulyStorageClient } from "../../src/huly/storage.js"
import { operationRegistry } from "../../src/mcp/tools/index.js"
import { TelemetryService } from "../../src/telemetry/telemetry.js"
import { makeFixturePort } from "./fixture.mjs"
import { hash } from "./measure.mjs"
import { parseOperationSuccess } from "./protocol.mjs"
import { monotonicNanos } from "./timing.mjs"

const parseJsonOutput = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))

const readMetrics = reads => ({
  sdkReads: reads,
  sdkReadCount: reads.length,
  modelReadCount: reads.filter(read => read.method === "findAllInModel").length,
  backendReadCount: reads.filter(read => read.method !== "findAllInModel").length
})

export const verifyCliPresentation = (request, mode, success, stdout) => {
  const parsed = parseOperationSuccess(request.operation, request.arguments, success)
  assert.deepEqual(parsed.warnings.map(warning => warning.code), request.warnings, `${request.label}: warnings`)
  assert.equal(request.error, false, `${request.label}: expected error cannot count as successful work`)
  if (mode === "json") {
    const output = parseJsonOutput(stdout)
    const rendered = parsed.warnings.length === 0 ? { result: output, warnings: [] } : output
    assert.deepEqual(parseOperationSuccess(request.operation, request.arguments, rendered), parsed, `${request.label}: JSON output facts`)
  } else {
    assert.ok(stdout.length > 1, `${request.label}: empty human output`)
    for (const warning of parsed.warnings) {
      assert.ok(stdout.includes(warning.code) && stdout.includes(warning.message), `${request.label}: human warning missing`)
    }
    const result = parsed.result
    const identifiers = request.operation === "list_issues" ? result.map(row => row.identifier)
      : request.operation === "get_issue_context" ? [result.issue.identifier]
      : []
    for (const identifier of identifiers) assert.ok(stdout.includes(identifier), `${request.label}: human issue identifier missing`)
    if (request.humanProjection !== undefined) assert.equal(stdout, request.humanProjection.exact, `${request.label}: human projection`)
  }
  return { structuredContent: parsed }
}

export const makeCliRuntime = async (fixture, { now = monotonicNanos, fail = false } = {}) => {
  const fixturePort = makeFixturePort(fixture, { fail })
  const context = await Effect.runPromise(Layer.build(Layer.mergeAll(
    fixturePort.layer, HulyStorageClient.testLayer({}), NodeServices.layer, TelemetryService.testLayer()
  )).pipe(Effect.scoped))
  const bundle = { hulyClient: Context.get(context, HulyClient), storageClient: Context.get(context, HulyStorageClient) }
  const tokenizer = new Tiktoken(ranks)
  const measureText = text => ({ utf8Bytes: Buffer.byteLength(text, "utf8"), tokens: tokenizer.encode(text).length, sha256: hash(text) })
  const calls = []
  const failedCommands = []
  const timing = []
  const run = effect => Effect.runPromise(effect.pipe(Effect.provide(context), Effect.provideService(Logger.LogToStderr, true)))
  const call = async (request, mode) => {
    const spec = cliCommandCatalog[request.operation]
    assert.ok(spec, `missing production CLI command ${request.operation}`)
    assert.deepEqual(request.argv.slice(0, spec.path.length), spec.path, `${request.label}: command path`)
    const operation = operationRegistry.getOperation(request.operation)
    const before = fixturePort.reads.length
    const writes = []
    const stderr = []
    const sink = chunks => new Writable({ write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk).toString("utf8")); done() } })
    const capturedConsole = new NodeConsole({ stdout: sink(writes), stderr: sink(stderr), colorMode: false })
    let success
    let parsed
    const ports = {
      getOperation: operationRegistry.getOperation,
      useClientBundle: use => use(bundle),
      downloadAttachment: () => Effect.die("read-only benchmark attempted download"),
      writeImage: () => Effect.die("read-only benchmark attempted image output"),
      renderSuccess: (result, globals, command) => Effect.sync(() => {
        success = result
        writes.push(renderOperationResult(result, globals, renderOptionsForTerminal({ columns: undefined, isTTY: false, noColor: false }, command.human)) + "\n")
      })
    }
    const started = now()
    try {
      await run(Effect.gen(function* () {
        parsed = yield* parseCliCommandLine(operation, spec, request.argv.slice(spec.path.length))
        yield* runCliToolWithPorts(ports, request.operation, parsed, undefined, "password")
      }).pipe(Effect.provideService(Console.Console, capturedConsole)))
      timing.push({ method: request.label, elapsedNanos: String(now() - started), received: true })
    } catch (error) {
      timing.push({ method: request.label, elapsedNanos: String(now() - started), received: false })
      failedCommands.push({ label: request.label, argv: request.argv, writes, stdout: writes.join(""), stderr: stderr.join(""), error: error.stack ?? String(error), ...readMetrics(fixturePort.reads.slice(before)) })
      throw error
    }
    const stdout = writes.join("")
    const reads = fixturePort.reads.slice(before)
    calls.push({ label: request.label, operation: request.operation, argv: request.argv,
      argvSerialized: measureText(JSON.stringify(request.argv)), stdout, stdoutSize: measureText(stdout), writes,
      warningCodes: success.warnings.map(warning => warning.code), warnings: success.warnings,
      ...readMetrics(reads)
    })
    const invocation = await run(buildCliInvocation(operation, spec, parsed))
    assert.deepEqual(invocation.input, request.arguments, `${request.label}: parsed arguments`)
    assert.equal(invocation.globals.json, mode === "json", `${request.label}: output mode`)
    return verifyCliPresentation(request, mode, success, stdout)
  }
  const listInput = operationRegistry.getOperation("list_issues").inputSchema
  const production = {
    catalogCommandCount: Object.keys(cliCommandCatalog).length,
    catalogSha256: hash(JSON.stringify(cliCommandCatalog)),
    listInputSha256: hash(JSON.stringify(listInput)),
    contextCommandAvailable: Object.hasOwn(cliCommandCatalog, "get_issue_context"),
    stateSupported: Object.hasOwn(listInput.properties, "state"),
    viewSupported: Object.hasOwn(listInput.properties, "view")
  }
  return { call, calls, timing, production, failedCommands }
}
