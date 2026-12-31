import { Effect, Schema, SchemaGetter, SchemaIssue } from "effect"

import { normalizeForComparison } from "../../utils/normalize.js"
import { enumValuesDescription } from "./shared.js"

export const IssuePriorityValues = ["urgent", "high", "medium", "low", "no-priority"] as const

const IssuePriorityLiteral = Schema.Literals(IssuePriorityValues)

const normalizedPriorityLookup = new Map(IssuePriorityValues.map((v) => [normalizeForComparison(v), v] as const))

export const IssuePrioritySchema = Schema.String.pipe(
  Schema.decodeTo(IssuePriorityLiteral, {
    decode: SchemaGetter.transformEffect((input, options) => {
      const match = normalizedPriorityLookup.get(normalizeForComparison(input))
      return match !== undefined
        ? Effect.succeed(match)
        : Effect.fail(
            new SchemaIssue.InvalidValue(
              { message: `Expected one of: ${enumValuesDescription(IssuePriorityValues)}` },
              input,
              options
            )
          )
    }),
    encode: SchemaGetter.passthrough()
  })
).annotate({
  title: "IssuePriority",
  description: `Issue priority level: ${enumValuesDescription(IssuePriorityValues)}`,
  jsonSchema: { type: "string", enum: [...IssuePriorityValues] }
})

export type IssuePriority = Schema.Schema.Type<typeof IssuePrioritySchema>
export const DEFAULT_ISSUE_PRIORITY: IssuePriority = "no-priority"
