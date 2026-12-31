import { describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { cliCommandCatalog } from "../../packages/huly-cli/src/catalog.js"
import { renderOperationResult } from "../../packages/huly-cli/src/render.js"
import { parseGetIssueContextParams } from "../../src/domain/schemas/issue-context.js"
import { getIssueContext } from "../../src/huly/operations/issue-context.js"
import { contextFixture } from "../helpers/issue-context-fixture.js"

describe("CLI issue context", () => {
  it.effect("preserves JSON and renders every bounded section with limits, overflow, full text and warnings", () =>
    Effect.gen(function* () {
      const fixture = contextFixture()
      const result = yield* parseGetIssueContextParams({
        project: "CTX",
        identifier: "CTX-1",
        commentLimit: 1,
        childLimit: 1
      }).pipe(Effect.flatMap(getIssueContext), Effect.provide(fixture.layer))
      const fullBody = "Complete multiline issue context content.\n".repeat(1000)
      const fullResult = {
        ...result,
        issue: { ...result.issue, description: fullBody },
        comments: { ...result.comments, items: result.comments.items.map((item) => ({ ...item, body: fullBody })) }
      }
      const success = { result: fullResult, warnings: fixture.warnings }
      const human = renderOperationResult(success, { json: false, yes: false }, { color: false, terminalWidth: 20 })
      for (const section of ["Issue", "Comments", "Children", "Blocked by", "Blocks", "Related issues", "Documents"])
        expect(human).toContain(section)
      expect(human).toContain("Comments (1 shown, limit 1, more available)")
      expect(human).toContain("Children (1 shown, limit 1, more available)")
      expect(human).toContain(JSON.stringify(fullBody))
      expect(human).toContain("issue_relation_metadata_degraded")
      expect(JSON.parse(renderOperationResult(success, { json: true, yes: false }))).toEqual({
        result: fullResult,
        warnings: fixture.warnings
      })
      expect(cliCommandCatalog.get_issue_context.path).toEqual(["issues", "context"])
      expect(cliCommandCatalog.get_issue_context.positional).toEqual(["project", "identifier"])
    })
  )
})
