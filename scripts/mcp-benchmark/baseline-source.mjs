import path from "node:path"

export const baselineSourcePlugin = ({ root, baselineRoot }) => ({
  name: "read-only-baseline-source",
  setup(builder) {
    const observer = path.join(root, "scripts/mcp-benchmark/protocol.mjs")
    builder.onResolve({ filter: /^\.\.\/\.\.\/src\// }, args => ({
      path: path.join(args.importer === observer ? root : baselineRoot, args.path.slice(6)).replace(/\.js$/, ".ts")
    }))
    builder.onResolve({ filter: /^\.\.\/\.\.\/packages\/huly-cli\/src\// }, args => ({
      path: path.join(baselineRoot, args.path.slice(6)).replace(/\.js$/, ".ts")
    }))
  }
})
