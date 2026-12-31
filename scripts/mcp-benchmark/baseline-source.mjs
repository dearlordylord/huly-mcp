import path from "node:path"
import { realpathSync } from "node:fs"

export const baselineSourcePlugin = ({ root, baselineRoot }) => ({
  name: "read-only-baseline-source",
  setup(builder) {
    const currentRoot = realpathSync(root)
    const referenceRoot = realpathSync(baselineRoot)
    const observer = path.join(currentRoot, "scripts/mcp-benchmark/protocol.mjs")
    builder.onResolve({ filter: /^\.\.\/\.\.\/src\// }, args => ({
      path: path.join(args.importer === observer ? currentRoot : referenceRoot, args.path.slice(6)).replace(/\.js$/, ".ts")
    }))
    builder.onResolve({ filter: /^\.\.\/\.\.\/packages\/huly-cli\/src\// }, args => ({
      path: path.join(referenceRoot, args.path.slice(6)).replace(/\.js$/, ".ts")
    }))
  }
})
