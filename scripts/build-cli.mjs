import { chmod, mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { build } from "esbuild"
import { Schema } from "effect"

import { parseCliBuildProvenance, parseExecutableCliText, retainCliBuildProvenance } from "./cli-build-provenance.ts"
import { expectedEffectCohort } from "./effect-cohort.ts"

const cliRoot = new URL("../packages/huly-cli/", import.meta.url)
const parseArguments = Schema.decodeUnknownSync(Schema.Union([
  Schema.Tuple([]),
  Schema.Tuple([Schema.String.pipe(Schema.check(Schema.isPattern(/^--outfile=.+$/u)))])
]))
const args = parseArguments(process.argv.slice(2))
const destination = resolve(fileURLToPath(cliRoot), args[0]?.slice("--outfile=".length) ?? "dist/index.cjs")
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
  outfile: destination,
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
await mkdir(dirname(destination), { recursive: true })
await writeFile(destination, bundle)
await chmod(destination, 0o755)
