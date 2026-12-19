# Workspace issue-label fixture

Use disposable issues in two local Huly projects. Build the candidate and load local integration credentials according to INTEGRATION_TESTING.md.

Seed a workspace-stored attachment with the same fields used by the UI issue-creation flow:

```bash
node scripts/run-bundled.mjs scripts/integration-issue-workspace-label-fixture.ts TEST TEST-1 workspace-label-356
```

Through the candidate MCP server, call `get_issue` for TEST-1, then `list_issues` for TEST with and without `label: "workspace-label-356"`. Each must expose the label or matching issue. A second project's filtered list must exclude TEST-1. Add the same label through `add_issue_label` and expect `labelAdded: false`. Remove it through `remove_issue_label` and read TEST-1 again until the label is absent, using the existing bounded eventual-consistency polling policy.

Repeat the public operations through CLI where available. Seed a second attachment for the same tag to exercise duplicate removal. Use ordinary MCP label addition on another disposable issue to retain coverage of project-stored attachments.

The helper deliberately creates one attachment per invocation. It supports preparing duplicate fixtures. Remove disposable issues and label definitions through public tools after assertions.
