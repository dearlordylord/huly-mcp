import { Schema } from "effect"

import type { EffectCohortMarker } from "./effect-cohort.js"

const BuildModulePathSchema = Schema.NonEmptyString.pipe(Schema.brand("BuildModulePath"))
const ImportSchema = Schema.Struct({ path: BuildModulePathSchema, external: Schema.optionalKey(Schema.Boolean) })
const EmittedByteCountSchema = Schema.Int.pipe(
  Schema.check(Schema.isGreaterThanOrEqualTo(0)),
  Schema.brand("EmittedByteCount")
)
const MetafileSchema = Schema.Struct({
  inputs: Schema.Record(BuildModulePathSchema, Schema.Struct({ imports: Schema.Array(ImportSchema) })),
  outputs: Schema.Record(
    BuildModulePathSchema,
    Schema.Struct({
      imports: Schema.Array(ImportSchema),
      inputs: Schema.Record(BuildModulePathSchema, Schema.Struct({ bytesInOutput: EmittedByteCountSchema }))
    })
  )
})
const parseMetafile = Schema.decodeUnknownSync(MetafileSchema)

export const parseCliBuildProvenance = (metadata: unknown, marker: EffectCohortMarker): EffectCohortMarker => {
  const metafile = parseMetafile(metadata)
  const effectInputs = Object.keys(metafile.inputs)
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => /(?:^|\/)node_modules\/effect\//u.test(path))
  if (effectInputs.length === 0) {
    throw new Error("CLI build metadata contains no bundled Effect inputs.")
  }
  if (effectInputs.some((path) => !path.includes(marker))) {
    throw new Error("CLI build metadata contains an unpatched or unexpected Effect cohort.")
  }
  const imports = [...Object.values(metafile.inputs), ...Object.values(metafile.outputs)].flatMap(
    (entry) => entry.imports
  )
  if (imports.some((entry) => entry.external && /^(?:effect|@effect\/[^/]+)(?:\/|$)/u.test(entry.path))) {
    throw new Error("CLI build metadata contains an unresolved external Effect import.")
  }
  const hasEmittedEffectBytes = Object.values(metafile.outputs).some((output) =>
    Object.entries(output.inputs).some(
      ([path, contribution]) => contribution.bytesInOutput > 0 && effectInputs.includes(path.replaceAll("\\", "/"))
    )
  )
  if (!hasEmittedEffectBytes) {
    throw new Error("CLI build metadata contains no emitted bytes from the certified Effect cohort.")
  }
  return marker
}

export const ExecutableCliTextSchema = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(/^#![^\n]*\n/u, { message: "CLI build output must start with an executable shebang." })
  ),
  Schema.brand("ExecutableCliText")
)
export type ExecutableCliText = Schema.Schema.Type<typeof ExecutableCliTextSchema>
export const parseExecutableCliText = Schema.decodeUnknownSync(ExecutableCliTextSchema)

export const retainCliBuildProvenance = (bundle: ExecutableCliText, marker: EffectCohortMarker): ExecutableCliText => {
  const newline = bundle.indexOf("\n")
  return ExecutableCliTextSchema.make(
    `${bundle.slice(0, newline + 1)}// Bundled Effect cohort: ${marker}\n${bundle.slice(newline + 1)}`
  )
}
