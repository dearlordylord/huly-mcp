import {
  deleteRelatedIssueSpaceTargetParamsJsonSchema,
  listRelatedIssueTargetsParamsJsonSchema,
  parseDeleteRelatedIssueSpaceTargetParams,
  parseListRelatedIssueTargetsParams,
  parseSetRelatedIssueTargetParams,
  setRelatedIssueTargetParamsJsonSchema
} from "../../domain/schemas/related-issue-targets.js"
import {
  deleteRelatedIssueSpaceTarget,
  listRelatedIssueTargets,
  setRelatedIssueTarget
} from "../../huly/operations/related-issue-targets.js"
import { createToolHandler, type RegisteredTool } from "./registry.js"

const CATEGORY = "issues" as const

export const relatedIssueTargetTools: ReadonlyArray<RegisteredTool> = [
  {
    name: "list_related_issue_targets",
    description:
      "List Huly related issue target rules. A spaceRule maps one space to a default related-issue project; a classRule maps an object class to a default related-issue project. Filter by either space name/ID or exact objectClass ID. targetProject is a project identifier or null.",
    category: CATEGORY,
    inputSchema: listRelatedIssueTargetsParamsJsonSchema,
    handler: createToolHandler(
      "list_related_issue_targets",
      parseListRelatedIssueTargetsParams,
      listRelatedIssueTargets
    )
  },
  {
    name: "set_related_issue_target",
    description:
      "Set a default target project for related issues. For a space locator, creates or updates that spaceRule. For an objectClass locator, only updates an existing classRule; this tool never creates classRule targets. Pass targetProject as a project identifier or null.",
    category: CATEGORY,
    inputSchema: setRelatedIssueTargetParamsJsonSchema,
    handler: createToolHandler(
      "set_related_issue_target",
      parseSetRelatedIssueTargetParams,
      setRelatedIssueTarget
    )
  },
  {
    name: "delete_related_issue_space_target",
    description:
      "Delete the related issue target spaceRule for a space name or ID. This only deletes spaceRule targets; classRule deletion is intentionally unsupported because class rules may be model-provided.",
    category: CATEGORY,
    inputSchema: deleteRelatedIssueSpaceTargetParamsJsonSchema,
    handler: createToolHandler(
      "delete_related_issue_space_target",
      parseDeleteRelatedIssueSpaceTargetParams,
      deleteRelatedIssueSpaceTarget
    )
  }
]
