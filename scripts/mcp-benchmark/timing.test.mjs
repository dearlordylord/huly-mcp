import assert from "node:assert/strict"
import { test } from "node:test"
import { receiveTimed } from "./timing.mjs"
test("timing ends at full response receipt and retains failures", async () => {
  const events = []
  let tick = 0n
  const now = () => ++tick
  const result = await receiveTimed(async () => ({ status: 200, text: async () => { events.push("received"); return "invalid JSON" } }), sample => events.push(sample), now)
  assert.equal(result.text, "invalid JSON")
  assert.deepEqual(events, ["received", { elapsedNanos: "1", status: 200, received: true }])
  await assert.rejects(receiveTimed(async () => { throw new Error("transport") }, sample => events.push(sample), now), /transport/)
  assert.deepEqual(events.at(-1), { elapsedNanos: "1", received: false })
})
