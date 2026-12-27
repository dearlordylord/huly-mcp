import { spawn } from "node:child_process"
import { createInterface } from "node:readline"

const compiler = spawn(process.execPath, ["node_modules/@typescript/native/bin/tsc", "-p", "tsconfig.json", "--noEmit"], {
  stdio: ["ignore", "pipe", "inherit"]
})

createInterface({ input: compiler.stdout, crlfDelay: Infinity }).on("line", (line) => {
  if (!/\(\d+,\d+\): suggestion TS\d+:/.test(line)) process.stdout.write(`${line}\n`)
})

compiler.on("close", (status) => {
  process.exitCode = status ?? 1
})
