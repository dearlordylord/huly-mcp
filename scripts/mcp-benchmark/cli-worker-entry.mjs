import { runCliWorker } from "./cli-worker.mjs"

runCliWorker(process.argv.slice(2)).then(
  report => process.stdout.write(JSON.stringify(report) + "\n"),
  error => { process.stderr.write(`${error.stack ?? error}\n`); process.exitCode = 1 }
)
