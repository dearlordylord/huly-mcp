import * as fc from "fast-check"
import { expect, it } from "vitest"

import { createRequestClientLifecycle } from "../../src/mcp/request-client-lifecycle.js"

it("shares one close and releases the lease once when acquisition or abort reenters close", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom("acquire", "abort"),
      fc.integer({ min: 1, max: 8 }),
      async (reentry, repetitions) => {
        const nestedClosures: Array<Promise<void>> = []
        let releases = 0
        const requestClose = () => {
          for (let index = 0; index < repetitions; index++) nestedClosures.push(lifecycle.close())
        }
        const lifecycle = createRequestClientLifecycle(async (signal) => {
          if (reentry === "acquire") requestClose()
          else signal.addEventListener("abort", requestClose, { once: true })
          return {
            bundle: "bundle",
            close: () => {
              releases++
            }
          }
        })

        const resolution = expect(lifecycle.resolve()).rejects.toThrow("closed during acquisition")
        const closing = lifecycle.close()
        await Promise.all([resolution, closing, ...nestedClosures])

        expect(releases).toBe(1)
        expect(nestedClosures).toHaveLength(repetitions)
        for (const nested of nestedClosures) expect(nested).toBe(closing)
      }
    ),
    {
      seed: 7341,
      numRuns: 50,
      examples: [
        ["acquire", 1],
        ["abort", 1]
      ]
    }
  )
})
