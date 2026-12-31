import { describe, expect, it } from "vitest"

import {
  parseCliBuildProvenance,
  parseExecutableCliText,
  retainCliBuildProvenance
} from "../../scripts/cli-build-provenance.js"
import { expectedEffectCohort } from "../../scripts/effect-cohort.js"

const { marker } = expectedEffectCohort()
const metadata = (input: string, externalPath?: string) => ({
  inputs: { [input]: { imports: [] } },
  outputs: {
    "dist/index.cjs": {
      imports: externalPath ? [{ path: externalPath, external: true }] : [],
      inputs: { [input]: { bytesInOutput: 1 } }
    }
  }
})
const effectPath = `../../node_modules/.pnpm/${marker}dist/index.js`

describe("CLI bundle provenance", () => {
  it("retains only the certified actual input cohort after the executable shebang", () => {
    const verified = parseCliBuildProvenance(metadata(effectPath, "ws"), marker)
    expect(verified).toBe(marker)
    expect(retainCliBuildProvenance(parseExecutableCliText("#!/usr/bin/env node\nconsole.log('ok')\n"), verified)).toBe(
      `#!/usr/bin/env node\n// Bundled Effect cohort: ${marker}\nconsole.log('ok')\n`
    )
  })

  it.each([{}, { [effectPath]: { bytesInOutput: 0 } }])(
    "rejects analyzed Effect with no emitted contribution %j",
    (emittedInputs) => {
      const input = metadata(effectPath)
      input.outputs["dist/index.cjs"].inputs = emittedInputs
      expect(() => parseCliBuildProvenance(input, marker)).toThrow(/no emitted bytes/u)
    }
  )

  it("normalizes Windows input paths", () => {
    expect(parseCliBuildProvenance(metadata(effectPath.replaceAll("/", "\\")), marker)).toBe(marker)
  })

  it.each([undefined, {}, { inputs: {}, outputs: { "dist/index.cjs": {} } }])(
    "rejects missing or malformed metadata %j",
    (input) => {
      expect(() => parseCliBuildProvenance(input, marker)).toThrow()
    }
  )

  it("rejects a build with no bundled Effect inputs", () => {
    expect(() => parseCliBuildProvenance(metadata("src/index.ts"), marker)).toThrow(/no bundled Effect inputs/u)
  })

  it.each([
    "node_modules/effect/dist/index.js",
    "node_modules/.pnpm/effect@0.0.1_patch_hash=other/node_modules/effect/dist/index.js"
  ])("rejects an unexpected cohort %s", (input) => {
    expect(() => parseCliBuildProvenance(metadata(input), marker)).toThrow(/unexpected Effect cohort/u)
  })

  it("rejects a mixed patched and unpatched cohort", () => {
    const input = metadata(effectPath)
    input.inputs["node_modules/effect/dist/index.js"] = { imports: [] }
    expect(() => parseCliBuildProvenance(input, marker)).toThrow(/unexpected Effect cohort/u)
  })

  it.each(["effect", "effect/Schema", "@effect/platform-node", "@effect/platform-node/NodeRuntime"])(
    "rejects unresolved external import %s",
    (external) => {
      expect(() => parseCliBuildProvenance(metadata(effectPath, external), marker)).toThrow(
        /unresolved external Effect import/u
      )
    }
  )

  it("checks external imports in input metadata too", () => {
    const input = { inputs: { [effectPath]: { imports: [{ path: "effect/Schema", external: true }] } }, outputs: {} }
    expect(() => parseCliBuildProvenance(input, marker)).toThrow(/unresolved external Effect import/u)
  })

  it.each(["console.log('ok')", "#!/usr/bin/env node"])("rejects missing shebang line %s", (bundle) => {
    expect(() => parseExecutableCliText(bundle)).toThrow(/executable shebang/u)
  })
})
