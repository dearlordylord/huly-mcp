import { resolve } from "node:path"
import { makeStdioBundleGrant } from "./stdio-bundle-grant.js"
import { Console, Effect, Schema } from "effect"

import { NonEmptyString } from "../src/domain/schemas/shared.js"
import { addSuccessfulOutputLines, OutputLineCount } from "./quality-output-budget.js"
import { Milliseconds, runBoundedCommand } from "./run-bounded-command.js"

const MILLISECONDS_PER_SECOND = 1_000
const MAXIMUM_SUCCESSFUL_OUTPUT_LINE_COUNT = 300
const SECOND = Milliseconds.make(MILLISECONDS_PER_SECOND)
const SECONDS_PER_MINUTE = 60
const TWO_MINUTE_COUNT = 2
const TEN_MINUTE_COUNT = 10
const MINUTE = Milliseconds.make(SECONDS_PER_MINUTE * SECOND)
const TWO_MINUTES = Milliseconds.make(TWO_MINUTE_COUNT * MINUTE)
const TEN_MINUTES = Milliseconds.make(TEN_MINUTE_COUNT * MINUTE)
const maximumSuccessfulOutputLines = OutputLineCount.make(MAXIMUM_SUCCESSFUL_OUTPUT_LINE_COUNT)
const PnpmEntryPoint = NonEmptyString.annotate({
  identifier: "PnpmEntryPoint",
  description: "Executable path injected by pnpm for nested quality-gate stages."
})
const pnpmEntryPoint = Schema.decodeUnknownSync(PnpmEntryPoint)(process.env.npm_execpath)

interface QualityGate {
  readonly args: ReadonlyArray<string>
  readonly name: string
  readonly timeout: Milliseconds
}

const gates: ReadonlyArray<QualityGate> = [
  { args: ["verify-movement-fixtures"], name: "movement fixture preflight", timeout: MINUTE },
  { args: ["test:movement-process"], name: "movement process checks", timeout: MINUTE },
  { args: ["test:discovery-process"], name: "discovery evidence checks", timeout: MINUTE },
  { args: ["test:upstream-reconciliation"], name: "upstream reconciliation process", timeout: MINUTE },
  { args: ["verify:effect-cohort"], name: "Effect dependency cohort", timeout: MINUTE },
  { args: ["build"], name: "build", timeout: TWO_MINUTES },
  { args: ["test:native"], name: "native stdio bridge", timeout: MINUTE },
  { args: ["typecheck"], name: "TypeScript and Effect diagnostics", timeout: TWO_MINUTES },
  { args: ["verify-schema-boundaries"], name: "schema boundaries", timeout: MINUTE },
  { args: ["circular"], name: "dependency cycles", timeout: MINUTE },
  { args: ["complexity"], name: "cyclomatic complexity", timeout: MINUTE },
  { args: ["verify-registry-metadata"], name: "registry metadata", timeout: MINUTE },
  { args: ["verify-registry-schema"], name: "registry schema", timeout: MINUTE },
  { args: ["verify-cli-integration-coverage"], name: "CLI integration coverage", timeout: TWO_MINUTES },
  { args: ["verify-sdk-parity"], name: "SDK parity", timeout: MINUTE },
  { args: ["verify-readme"], name: "README synchronization", timeout: MINUTE },
  { args: ["verify-cli-readme"], name: "CLI README synchronization", timeout: TWO_MINUTES },
  { args: ["verify-cli-skill"], name: "CLI Agent Skill synchronization", timeout: MINUTE },
  { args: ["verify-cli-skill-package"], name: "CLI Agent Skill package smoke", timeout: TWO_MINUTES },
  { args: ["verify-cli-package-closure"], name: "CLI package dependency closure", timeout: MINUTE },
  { args: ["lint"], name: "lint and duplication", timeout: TWO_MINUTES },
  { args: ["test:coverage"], name: "tests and coverage", timeout: TEN_MINUTES }
]

let successfulOutputLines = OutputLineCount.make(0)

for (const gate of gates) {
  const previousGrant = process.env.HULY_TEST_STDIO_BUNDLE
  if (gate.args[0] === "test:coverage")
    process.env.HULY_TEST_STDIO_BUNDLE = await makeStdioBundleGrant(resolve("dist/index.cjs"))
  const result = await runBoundedCommand({
    args: gate.args,
    executable: pnpmEntryPoint,
    name: `Quality gate '${gate.name}'`,
    timeoutMilliseconds: gate.timeout
  }).finally(() => {
    if (previousGrant === undefined) delete process.env.HULY_TEST_STDIO_BUNDLE
    else process.env.HULY_TEST_STDIO_BUNDLE = previousGrant
  })
  successfulOutputLines = addSuccessfulOutputLines({
    currentOutputLines: successfulOutputLines,
    maximumOutputLines: maximumSuccessfulOutputLines,
    stageName: gate.name,
    stageOutputLines: result.outputLineCount
  })
}

Effect.runSync(
  Console.log(`Quality gate emitted ${successfulOutputLines}/${maximumSuccessfulOutputLines} successful output lines.`)
)
