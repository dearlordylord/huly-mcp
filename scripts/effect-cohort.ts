import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

import { Schema } from "effect"

const EffectVersionSchema = Schema.String.pipe(Schema.check(Schema.isPattern(/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/u)))
export const EffectCohortMarkerSchema = Schema.TemplateLiteral([
  "effect@",
  EffectVersionSchema,
  "_patch_hash=",
  Schema.String.pipe(Schema.check(Schema.isPattern(/^[a-f0-9]{64}$/u))),
  "/node_modules/effect/"
]).pipe(Schema.brand("EffectCohortMarker"))
export type EffectCohortMarker = Schema.Schema.Type<typeof EffectCohortMarkerSchema>
const parseEffectCohortMarker = Schema.decodeUnknownSync(EffectCohortMarkerSchema)

const parseEffectPin = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ devDependencies: Schema.Struct({ effect: EffectVersionSchema }) }))
)

export const expectedEffectCohort = () => {
  const manifest = readFileSync(new URL("../package.json", import.meta.url), "utf8")
  const version = parseEffectPin(manifest).devDependencies.effect
  const patch = readFileSync(new URL(`../patches/effect@${version}.patch`, import.meta.url))
  const hash = createHash("sha256").update(patch).digest("hex")
  return { marker: parseEffectCohortMarker(`effect@${version}_patch_hash=${hash}/node_modules/effect/`), version }
}
