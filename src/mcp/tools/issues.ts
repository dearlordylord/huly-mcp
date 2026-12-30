import {
  GetIssueContextResultSchema,
  getIssueContextParamsJsonSchema,
  parseGetIssueContextParams
} from "../../domain/schemas/issue-context.js"
import { getIssueContext } from "../../huly/operations/issue-context.js"
import {
  addIssueRelationParamsJsonSchema,
  listIssueRelationsParamsJsonSchema,
  parseAddIssueRelationParams,
  parseListIssueRelationsParams,
  parseRemoveIssueRelationParams,
  removeIssueRelationParamsJsonSchema,
  AddIssueRelationResultSchema,
  ListIssueRelationsResultSchema,
  RemoveIssueRelationResultSchema
} from "../../domain/schemas/relations.js"
import {
  addLabelParamsJsonSchema,
  createIssueParamsJsonSchema,
  deleteIssueParamsJsonSchema,
  getIssueParamsJsonSchema,
  listIssuesParamsJsonSchema,
  moveIssueParamsJsonSchema,
  parseAddLabelParams,
  parseCreateIssueParams,
  parseDeleteIssueParams,
  parseGetIssueParams,
  parseListIssuesParams,
  parseMoveIssueParams,
  parseRemoveLabelParams,
  parseUpdateIssueParams,
  removeLabelParamsJsonSchema,
  updateIssueParamsJsonSchema
} from "../../domain/schemas/issues.js"
import {
  addTemplateChildParamsJsonSchema,
  createIssueFromTemplateParamsJsonSchema,
  createIssueTemplateParamsJsonSchema,
  deleteIssueTemplateParamsJsonSchema,
  getIssueTemplateParamsJsonSchema,
  listIssueTemplatesParamsJsonSchema,
  parseAddTemplateChildParams,
  parseCreateIssueFromTemplateParams,
  parseCreateIssueTemplateParams,
  parseDeleteIssueTemplateParams,
  parseGetIssueTemplateParams,
  parseListIssueTemplatesParams,
  parseRemoveTemplateChildParams,
  parseUpdateIssueTemplateParams,
  removeTemplateChildParamsJsonSchema,
  updateIssueTemplateParamsJsonSchema,
  AddTemplateChildResultSchema,
  CreateIssueFromTemplateResultSchema,
  CreateIssueTemplateResultSchema,
  DeleteIssueTemplateResultSchema,
  GetIssueTemplateResultSchema,
  ListIssueTemplatesResultSchema,
  RemoveTemplateChildResultSchema,
  UpdateIssueTemplateResultSchema
} from "../../domain/schemas/issue-templates.js"
import { HULY_NATIVE_REFERENCE_MARKDOWN_INPUT } from "../../domain/schemas/document-native-references.js"
import {
  linkDocumentToIssueParamsJsonSchema,
  parseLinkDocumentToIssueParams,
  parseUnlinkDocumentFromIssueParams,
  unlinkDocumentFromIssueParamsJsonSchema,
  LinkDocumentToIssueResultSchema,
  UnlinkDocumentFromIssueResultSchema
} from "../../domain/schemas/document-relations.js"

import {
  AddIssueLabelResultSchema,
  CreateIssueResultSchema,
  DeleteIssueResultSchema,
  GetIssueResultSchema,
  ListIssuesResultSchema,
  MoveIssueResultSchema,
  RemoveIssueLabelResultSchema,
  UpdateIssueResultSchema
} from "../../domain/schemas/issues-results.js"
import { enumValuesDescription } from "../../domain/schemas/shared.js"
import { StatusCategoryValues } from "../../domain/schemas/task-management.js"
import { linkDocumentToIssue, unlinkDocumentFromIssue } from "../../huly/operations/document-relations.js"
import {
  addTemplateChild,
  createIssueFromTemplate,
  createIssueTemplate,
  deleteIssueTemplate,
  getIssueTemplate,
  listIssueTemplates,
  removeTemplateChild,
  updateIssueTemplate
} from "../../huly/operations/issue-templates.js"
import {
  addLabel,
  createIssue,
  deleteIssue,
  getIssue,
  listIssues,
  moveIssue,
  updateIssue
} from "../../huly/operations/issues.js"
import { removeIssueLabel } from "../../huly/operations/labels.js"
import { addIssueRelation, listIssueRelations, removeIssueRelation } from "../../huly/operations/relations.js"
import { issueComponentTools } from "./issue-components.js"
import { defineTool, type RegisteredTool } from "./registry.js"
const CATEGORY = "issues" as const
export const issueTools = [
  defineTool(
    {
      name: "list_issues",
      description: `Query Huly issues with optional filters. Returns a bare array sorted by modification date (newest first), limited to 50 by default (maximum 200); a limited list may be incomplete. Use view=compact for stable issueId, identifier, title, status and available priority/assignee without unused metadata reads; omitted view defaults to summary with creator, milestone and labels. View and state are independent. Use state=open for UnStarted/ToDo/Active, state=closed for Won/Lost, or state=all without category filtering. Explicit state cannot combine with status or statusCategory. Supports filtering by project, exact workflow status name (status), Huly SDK task.statusCategory key (statusCategory: ${enumValuesDescription(
        StatusCategoryValues
      )}), assignee (email, Person display name, or exact agent UserProfile title), creator (raw Person ID, exact email, or exact display name), component, a human-readable attached label title (label, exact and case-insensitive), milestone (project-scoped ID or exact case-insensitive label), milestone presence (hasMilestone), parentIssue (to list children of a specific issue), and isTopLevel (to return only native top-level issues). Creator, label, and milestone filters are applied before the result limit; ambiguous creator display names fail actionably and unknown creators return an empty list. Summary rows include creator as a stable Person reference { id, name?, email? } when resolvable and the assigned milestone as { id, label } when resolvable. Supports searching by title substring (titleSearch) and description content (descriptionSearch). Summary rows include deterministic label summaries with title and available color; missing labels are an empty array, duplicate titles collapse case-insensitively while preferring a valid color, and unusable partial attachments are omitted with a tool warning.`,
      category: CATEGORY,
      inputSchema: listIssuesParamsJsonSchema,
      resultSchema: ListIssuesResultSchema
    },
    parseListIssuesParams,
    listIssues
  ),
  defineTool(
    {
      name: "get_issue",
      description:
        "Retrieve full details for a Huly issue including markdown description, its creator as a stable Person reference { id, name?, email? } when resolvable, its assigned milestone as { id, label } when resolvable, and deterministic attached-label summaries with title and available color. Missing labels are an empty array, duplicate titles collapse case-insensitively while preferring a valid color, and unusable partial creator or label metadata is omitted with one bounded tool warning. Use this to view issue content, classification, or full metadata. Use get_issue_context for recent discussion, children, and dependencies. identifier accepts a project-local identifier/number or stable issue ID; stable IDs resolve across the workspace after movement and return the actual project. The supplied project must exist.",
      category: CATEGORY,
      inputSchema: getIssueParamsJsonSchema,
      resultSchema: GetIssueResultSchema
    },
    parseGetIssueParams,
    getIssue
  ),
  defineTool(
    {
      name: "get_issue_context",
      description:
        "Prepare to work on a Huly issue in one read-only call. Returns full issue details, newest comments displayed chronologically, compact children ordered by latest modification, and independent blockedBy, blocks, relations and documents groups. Every group contains items, effective limit and hasMore; row limits preserve full text. commentLimit defaults to 10; childLimit and relationLimit default to 20; each accepts 1–50. Relation limits apply independently to each group. Direct references retain stored order; inverse blocks use ascending stable ID. identifier accepts the same project-local identifier/number or workspace-wide stable ID as get_issue, including moved IDs; the supplied project must exist. All sections use the resolved issue and actual project under the caller identity. Unavailable reference metadata retains backend IDs with bounded warnings. Authorization and SDK failures fail the operation; an inverse lookup that cannot prove completeness within 200 candidates fails explicitly.",
      category: CATEGORY,
      inputSchema: getIssueContextParamsJsonSchema,
      resultSchema: GetIssueContextResultSchema
    },
    parseGetIssueContextParams,
    getIssueContext
  ),
  defineTool(
    {
      name: "create_issue",
      description:
        "Create a new issue in a Huly project. Assignee accepts an email, Person display name, or exact agent UserProfile title and always stores the linked Person. Omit parentIssue for a native top-level issue, or specify parentIssue to create a sub-issue. Optionally set taskType by ID or display name; it is resolved within the target project's project type, and status is validated against that task type's workflow. Use list_task_types or get_project_type to discover valid task types and statuses. Description supports markdown formatting; markdown links to current-workspace Huly browse URLs with _class, _id, and label become native references, while external URLs stay normal links. Returns the created issue identifier.",
      category: CATEGORY,
      inputSchema: createIssueParamsJsonSchema,
      resultSchema: CreateIssueResultSchema
    },
    parseCreateIssueParams,
    createIssue
  ),
  defineTool(
    {
      name: "update_issue",
      searchSummary:
        "Update Huly issue fields, assign or unassign its owner, and change status or task type. Only supplied fields change.",
      description:
        "Update fields on an existing Huly issue. Assignee accepts an email, Person display name, or exact agent UserProfile title and always stores the linked Person; use null to unassign. Optionally set taskType by ID or display name; it is resolved within the target project's project type, and the status is preserved only when valid for the new task type. Use list_task_types or get_project_type to discover valid task types and statuses. Only provided fields are modified. Description updates support markdown; markdown links to current-workspace Huly browse URLs with _class, _id, and label become native references, while external URLs stay normal links.",
      category: CATEGORY,
      inputSchema: updateIssueParamsJsonSchema,
      resultSchema: UpdateIssueResultSchema
    },
    parseUpdateIssueParams,
    updateIssue
  ),
  defineTool(
    {
      name: "add_issue_label",
      description: "Add a tag/label to a Huly issue. Creates the tag if it doesn't exist in the project.",
      category: CATEGORY,
      inputSchema: addLabelParamsJsonSchema,
      resultSchema: AddIssueLabelResultSchema
    },
    parseAddLabelParams,
    addLabel
  ),
  defineTool(
    {
      name: "remove_issue_label",
      searchSummary: "Detach a label from a Huly issue without deleting the label definition.",
      description:
        "Remove a tag/label from a Huly issue. Detaches the label reference; does not delete the label definition.",
      category: CATEGORY,
      inputSchema: removeLabelParamsJsonSchema,
      resultSchema: RemoveIssueLabelResultSchema
    },
    parseRemoveLabelParams,
    removeIssueLabel
  ),
  defineTool(
    {
      name: "delete_issue",
      searchSummary: "Permanently delete a Huly issue. This action cannot be undone.",
      description: "Permanently delete a Huly issue. This action cannot be undone.",
      category: CATEGORY,
      inputSchema: deleteIssueParamsJsonSchema,
      resultSchema: DeleteIssueResultSchema
    },
    parseDeleteIssueParams,
    deleteIssue
  ),
  defineTool(
    {
      name: "move_issue",
      searchSummary:
        "Move a Huly issue tree within or across projects. Cross-project identifiers change; IDs persist. Preflight may refuse. Never auto-retry an uncertain move.",
      description:
        "Move an issue tree within its project, preserving IDs, identifiers and attributes. issue/parent accept full identifiers or stable IDs; project accepts identifier or stable ID. destination forms: {project: 'HULY'} for project top level, {parent: 'HULY-42'} to infer the parent project, {project: 'HULY', parent: 'HULY-42'} requiring agreement, or {parent: null} for current project top level. Cross-project movement supports complete compatible trees with equal project types and actual supported kind/status, component/milestone references preserved when valid or matched by literal unique name; otherwise blocked with candidates for exact per-task resolutions {issueId,field,from,to}, where to is a valid destination ID or null to clear. All discoverable conflicts are returned before writes. Comments (including threads/nested attachments), issue attachments, labels, time reports and audited activity/replies/reactions follow the move; historical payloads and independent links stay intact. Unknown record classes/collection edges or discovery limits cause a pre-write refusal. Restricted projects are refused; private destinations require membership. Tree discovery follows attachments, and all task conflicts and resolutions are checked before number allocation. Consent never extends to siblings or newly discovered children. Safety limits refuse a complete move before writes; successful mappings include every task. Cross-project identifiers change; stable IDs and independent references remain. Omit resolutions for same-project calls, including no-ops. Inspects hierarchy before writes and verifies after execution; inconsistent or uncertain outcomes include inspection guidance. Never automatically retry an uncertain move.",
      category: CATEGORY,
      inputSchema: moveIssueParamsJsonSchema,
      resultSchema: MoveIssueResultSchema
    },
    parseMoveIssueParams,
    moveIssue
  ),
  ...issueComponentTools,
  defineTool(
    {
      name: "list_issue_templates",
      description:
        "List issue templates in a Huly project. Templates define reusable issue configurations. Returns templates sorted by modification date (newest first).",
      category: CATEGORY,
      inputSchema: listIssueTemplatesParamsJsonSchema,
      resultSchema: ListIssueTemplatesResultSchema
    },
    parseListIssueTemplatesParams,
    listIssueTemplates
  ),
  defineTool(
    {
      name: "get_issue_template",
      description:
        "Retrieve full details for a Huly issue template including children (sub-task templates). Use this to view template content, default values, and child template IDs.",
      category: CATEGORY,
      inputSchema: getIssueTemplateParamsJsonSchema,
      resultSchema: GetIssueTemplateResultSchema
    },
    parseGetIssueTemplateParams,
    getIssueTemplate
  ),
  defineTool(
    {
      name: "create_issue_template",
      description:
        "Create a new issue template in a Huly project. Templates define default values for new issues. Template and child descriptions support markdown. " +
        HULY_NATIVE_REFERENCE_MARKDOWN_INPUT +
        " Optionally include children (sub-task templates) that will become sub-issues when creating issues from this template. Returns the created template ID and title.",
      category: CATEGORY,
      inputSchema: createIssueTemplateParamsJsonSchema,
      resultSchema: CreateIssueTemplateResultSchema
    },
    parseCreateIssueTemplateParams,
    createIssueTemplate
  ),
  defineTool(
    {
      name: "create_issue_from_template",
      description:
        "Create a new issue from a template. Applies template defaults, allowing overrides for specific fields. Description override supports markdown. " +
        HULY_NATIVE_REFERENCE_MARKDOWN_INPUT +
        " If the template has children (sub-task templates), sub-issues are created automatically unless includeChildren is set to false. Returns the created issue identifier and count of children created.",
      category: CATEGORY,
      inputSchema: createIssueFromTemplateParamsJsonSchema,
      resultSchema: CreateIssueFromTemplateResultSchema
    },
    parseCreateIssueFromTemplateParams,
    createIssueFromTemplate
  ),
  defineTool(
    {
      name: "update_issue_template",
      description:
        "Update fields on an existing Huly issue template. Only provided fields are modified. Description supports markdown. " +
        HULY_NATIVE_REFERENCE_MARKDOWN_INPUT,
      category: CATEGORY,
      inputSchema: updateIssueTemplateParamsJsonSchema,
      resultSchema: UpdateIssueTemplateResultSchema
    },
    parseUpdateIssueTemplateParams,
    updateIssueTemplate
  ),
  defineTool(
    {
      name: "delete_issue_template",
      description: "Permanently delete a Huly issue template. This action cannot be undone.",
      category: CATEGORY,
      inputSchema: deleteIssueTemplateParamsJsonSchema,
      resultSchema: DeleteIssueTemplateResultSchema
    },
    parseDeleteIssueTemplateParams,
    deleteIssueTemplate
  ),
  defineTool(
    {
      name: "add_template_child",
      description:
        "Add a child (sub-task) template to an issue template. The child defines default values for sub-issues created when using create_issue_from_template. Child description supports markdown. " +
        HULY_NATIVE_REFERENCE_MARKDOWN_INPUT +
        " Returns the child template ID.",
      category: CATEGORY,
      inputSchema: addTemplateChildParamsJsonSchema,
      resultSchema: AddTemplateChildResultSchema
    },
    parseAddTemplateChildParams,
    addTemplateChild
  ),
  defineTool(
    {
      name: "remove_template_child",
      description:
        "Remove a child (sub-task) template from an issue template by its child ID. Get child IDs from get_issue_template response.",
      category: CATEGORY,
      inputSchema: removeTemplateChildParamsJsonSchema,
      resultSchema: RemoveTemplateChildResultSchema
    },
    parseRemoveTemplateChildParams,
    removeTemplateChild
  ),
  defineTool(
    {
      name: "add_issue_relation",
      description:
        "Add a relation between two issues. Relation types: 'blocks' (source blocks target — pushes into target's blockedBy), 'is-blocked-by' (source is blocked by target — pushes into source's blockedBy), 'relates-to' (bidirectional link — updates both sides). targetIssue accepts cross-project identifiers like 'OTHER-42'. No-op if the relation already exists.",
      category: CATEGORY,
      inputSchema: addIssueRelationParamsJsonSchema,
      resultSchema: AddIssueRelationResultSchema
    },
    parseAddIssueRelationParams,
    addIssueRelation
  ),
  defineTool(
    {
      name: "remove_issue_relation",
      description:
        "Remove a relation between two issues. Mirrors add_issue_relation: 'blocks' pulls from target's blockedBy, 'is-blocked-by' pulls from source's blockedBy, 'relates-to' pulls from both sides. No-op if the relation doesn't exist.",
      category: CATEGORY,
      inputSchema: removeIssueRelationParamsJsonSchema,
      resultSchema: RemoveIssueRelationResultSchema
    },
    parseRemoveIssueRelationParams,
    removeIssueRelation
  ),
  defineTool(
    {
      name: "list_issue_relations",
      description:
        "List all relations of an issue. Returns blockedBy (issues blocking this one), blocks (issues this one blocks), relations (bidirectional issue links), and documents (linked documents with title/teamspace).",
      category: CATEGORY,
      inputSchema: listIssueRelationsParamsJsonSchema,
      resultSchema: ListIssueRelationsResultSchema
    },
    parseListIssueRelationsParams,
    listIssueRelations
  ),
  defineTool(
    {
      name: "link_document_to_issue",
      description:
        "Link a Huly document to an issue. The link appears in the issue's Relations panel in the UI. Idempotent: no-op if the document is already linked. Use list_issue_relations to see linked documents.",
      category: CATEGORY,
      inputSchema: linkDocumentToIssueParamsJsonSchema,
      resultSchema: LinkDocumentToIssueResultSchema
    },
    parseLinkDocumentToIssueParams,
    linkDocumentToIssue
  ),
  defineTool(
    {
      name: "unlink_document_from_issue",
      description: "Remove a document link from an issue. Idempotent: no-op if the document is not linked.",
      category: CATEGORY,
      inputSchema: unlinkDocumentFromIssueParamsJsonSchema,
      resultSchema: UnlinkDocumentFromIssueResultSchema
    },
    parseUnlinkDocumentFromIssueParams,
    unlinkDocumentFromIssue
  )
] as const satisfies ReadonlyArray<RegisteredTool>
