---
"@firfi/huly-mcp": minor
---

Read-path fixes and card comments:

- `get_issue` now returns attached labels (title + color); previously labels were write-only.
- `list_issues` gains a `label` filter (case-insensitive tag title match).
- New card comment tools: `list_card_comments`, `add_card_comment`, `update_card_comment`, `delete_card_comment`.
- `list_activity` no longer fails with "produced invalid output" when Huly's CockroachDB backend returns `null` for `isPinned`, `replies`, or `reactions`.
- New `read_attachment_content` tool: reads image attachments (≤4MB) and returns them as MCP image content blocks so AI clients can actually see screenshots attached to issues, comments, and cards.
- `log_time` no longer double-counts: removed the manual `reportedTime`/`reports` update (Huly's server-side trigger already maintains issue aggregates), and the report's `employee` is now resolved from the authenticated account so entries render and can be deleted in the UI.
- Time units corrected across tool descriptions: Huly stores estimation and time reports in HOURS (0.25 = 15 min, 8 = one work day); descriptions previously said minutes.
- `schedule_todo` work slots are now visible in the Planner UI: slots are created with the user's personal calendar, primary social id, participants, a real eventId, and blockTime, matching the Huly UI's own creation path (previously empty placeholder values made slots invisible).
- `list_notification_providers` / `list_notification_types` no longer fail with a misleading "Connection error": provider and type definitions live in the model space and are now read via the model query path.
- Workflow status metadata is resolved from the local model first, falling back to the server only for unresolved refs. On Huly 0.7 servers where the data-backend Status query always fails, this removes a failed roundtrip (and a "Diagnostic trail" log line) from every issue-related call.
- Issues created without a parent now attach to Huly's NoParent sentinel (matching the Huly UI) instead of the project document. The old behavior made the UI render a phantom parent on every MCP-created issue and excluded those issues from parent-only filters. `move_issue` with `newParent: null` now also detaches to the sentinel (and can be used to repair previously mis-attached issues), and `list_issues`' `isTopLevel` filter matches the sentinel convention.
- Card versioning is now supported over MCP: `get_card` returns the Huly core versioning fields (`version`, `baseId`, `isLatest`, `readonly`) for cards whose type enables versioning, `list_card_versions` returns every version sharing a card's `baseId` sorted by version number, `create_card_version` snapshots the current latest into a new version (the Huly UI's New version action), and `restore_card_version` non-destructively snapshots an earlier version into a new latest version.
- `set_custom_field` now writes date fields as a Unix-millisecond number instead of a raw string, accepting either an epoch-millisecond string or an ISO date (e.g. `2026-07-24`). Previously date values were stored as strings, which rendered as NaN and could not be corrected over MCP.
- Notification tools work on REST-connected servers: `list_notification_providers` falls back to the plugin's builtin provider ids (Inbox/Push/Sound) when the model carries no provider documents, `update_notification_type_setting` validates type ids against the model (trusting the caller's id when the model has no type documents at all), and `get_unread_notification_count` requests the total explicitly instead of returning -1.
- Upload tool descriptions corrected: `filePath` is resolved on the MCP server host (not the client machine) and is no longer described as "preferred"; `data` (base64) never had a 10KB limit — the real cap is 100MB — and is now the documented choice for client-local files.
