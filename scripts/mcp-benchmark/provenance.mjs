import { readFile } from "node:fs/promises"
import path from "node:path"
import { Schema } from "effect"

export const PackageVersions = Schema.Record(Schema.String, Schema.NonEmptyString)
const Package = Schema.Struct({ version: Schema.NonEmptyString })
const packages = ["effect", "@effect/platform-node", "@hcengineering/api-client", "js-tiktoken", "esbuild"]
export const packageVersions = async () => Schema.decodeUnknownSync(PackageVersions)(Object.fromEntries(
  await Promise.all(packages.map(async name => {
    const entry = path.resolve("node_modules", name, "package.json")
    const parsed = Schema.decodeUnknownSync(Schema.fromJsonString(Package))(await readFile(path.resolve(entry), "utf8"))
    return [name, parsed.version]
  }))
))
