import { chmod, mkdir, readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

import { build } from "esbuild"
import { Schema } from "effect"

import { parseCliBuildProvenance, parseExecutableCliText, retainCliBuildProvenance } from "./cli-build-provenance.ts"
import { expectedEffectCohort } from "./effect-cohort.ts"

const cliRoot = new URL("../packages/huly-cli/", import.meta.url)
const parseManifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ version: Schema.NonEmptyString })))
const { version } = parseManifest(await readFile(new URL("package.json", cliRoot), "utf8"))
const result = await build({
  absWorkingDir: fileURLToPath(cliRoot),
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  minifyWhitespace: true,
  minifySyntax: true,
  minifyIdentifiers: true,
  keepNames: true,
  logLevel: "warning",
  outfile: "dist/index.cjs",
  external: ["ws", "@napi-rs/keyring", "dbus-next"],
  define: { PKG_VERSION: JSON.stringify(version) },
  metafile: true,
  write: false
})
const marker = parseCliBuildProvenance(result.metafile, expectedEffectCohort().marker)
const output = result.outputFiles?.[0]
if (!output || result.outputFiles.length !== 1) {
  throw new Error("CLI build must produce exactly one executable bundle.")
}
const bundle = retainCliBuildProvenance(parseExecutableCliText(output.text), marker)
await mkdir(new URL("dist/", cliRoot), { recursive: true })
const destination = new URL("dist/index.cjs", cliRoot)
await writeFile(destination, bundle)
await chmod(destination, 0o755)
