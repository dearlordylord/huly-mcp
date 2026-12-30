import type { ChatMessage } from "@hcengineering/chunter"
import { SortingOrder } from "@hcengineering/core"
import type { Issue } from "@hcengineering/tracker"
import { Schema } from "effect"
import { IssueId } from "../src/domain/schemas/shared.js"
import { chunter, tracker } from "../src/huly/huly-plugins.js"
import { hulyQuery } from "../src/huly/operations/query-helpers.js"
import { makeRelatedDocEntry } from "../src/huly/operations/relations-shared.js"
import { toRef } from "../src/huly/operations/sdk-boundary.js"
import { connectIntegrationHuly } from "./integration-huly-client.js"

const CANDIDATE_LIMIT = 201
const REQUIRED_BLOCKING_MATCHES = 2
const main = async () => {
  const issue = Schema.decodeUnknownSync(IssueId)(process.argv[2])
  const { client } = await connectIntegrationHuly()
  try {
    const query = hulyQuery<Issue>({ blockedBy: makeRelatedDocEntry(issue, tracker.class.Issue) })
    const all = await client.findAll<Issue>(tracker.class.Issue, query, {
      limit: CANDIDATE_LIMIT,
      sort: { _id: SortingOrder.Ascending }
    })
    const first = await client.findAll<Issue>(tracker.class.Issue, query, {
      limit: 1,
      sort: { _id: SortingOrder.Ascending }
    })
    const ids = Schema.decodeSync(Schema.Array(IssueId))(all.map((row) => row._id))
    if (
      ids.length < REQUIRED_BLOCKING_MATCHES ||
      ids.length > CANDIDATE_LIMIT ||
      JSON.stringify(ids) !== JSON.stringify([...ids].sort()) ||
      first.length !== 1 ||
      first[0]?._id !== ids[0]
    )
      throw new Error("Inverse backend sort/limit mismatch")
    if (all.some((row) => !row.blockedBy?.some((reference) => String(reference._id) === issue)))
      throw new Error("Inverse backend predicate mismatch")
    const comments = await client.findAll<ChatMessage>(
      chunter.class.ChatMessage,
      hulyQuery<ChatMessage>({ attachedTo: toRef<Issue>(issue), attachedToClass: tracker.class.Issue }),
      { limit: 1, sort: { createdOn: SortingOrder.Descending, _id: SortingOrder.Ascending } }
    )
    if (comments.length !== 1) throw new Error("Comment backend limit mismatch")
    process.stdout.write(
      JSON.stringify({ inverseSortAndLimit: "verified", inverseMatches: ids.length, newestCommentLimit: "verified" }) +
        "\n"
    )
  } finally {
    await client.close()
  }
}
void main().catch(() => {
  process.stderr.write("Context backend sort/limit probe failed.\n")
  process.exitCode = 1
})
