import type { Person } from "@hcengineering/contact"
import type { WithLookup } from "@hcengineering/core"
import type { Issue } from "@hcengineering/tracker"

import { IssueId, type StatusName } from "../../domain/schemas/shared.js"
import { priorityToString } from "./issues-shared.js"

export const issueCompactProjection = (
  issue: WithLookup<Issue> & { $lookup?: { assignee?: Person } },
  status: StatusName
) => {
  const priority = priorityToString(issue.priority)
  const assignee = issue.$lookup?.assignee?.name
  return {
    issueId: IssueId.make(issue._id),
    identifier: issue.identifier,
    title: issue.title,
    status,
    ...(priority === undefined ? {} : { priority }),
    ...(assignee === undefined ? {} : { assignee })
  }
}
