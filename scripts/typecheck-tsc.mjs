import { spawn } from "node:child_process"
import { createInterface } from "node:readline"

const compiler = spawn(process.execPath, ["node_modules/@typescript/native/bin/tsc", "-p", "tsconfig.json", "--noEmit"], {
  stdio: ["ignore", "pipe", "inherit"]
})

createInterface({ input: compiler.stdout, crlfDelay: Infinity }).on("line", (line) => {
  const category = /(?:^|\(\d+,\d+\): )(\w+) TS\d+:/.exec(line)?.[1]
  if (category !== "suggestion") process.stdout.write(`${line}\n`)
})

compiler.on("close", (status) => {
  process.exitCode = status ?? 1
})
