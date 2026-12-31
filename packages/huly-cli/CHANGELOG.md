# @firfi/huly-cli

## 0.56.0

### Minor Changes

- d8373e7: Add open/closed issue filters, compact issue lists, and bounded issue context with full descriptions and independently limited comments, children, and relations. Expose the same reads through the CLI, including `huly issues context`. Improve discovery ranking and concise search previews while preserving tool visibility and warnings.
  
  Reduce the CLI bundle size while preserving function and class names in diagnostics.

## 0.55.1

### Patch Changes

- eac1636: Refresh runtime dependencies, including credential storage and telemetry, and update the build and test tooling.

## 0.55.0

### Minor Changes

- 1eb4e92: `list_documents` and `get_document` (CLI `documents list` and `documents get`) now return `parent`: the parent document ID, or `null` for a document at the teamspace root. Agents can see the document tree without extra calls, and pass the ID straight to `move_document`.

### Patch Changes

- 55e860b: Restore inverse issue dependency results from `list_issue_relations` and `issues relations list` on Huly REST backends by querying RelatedDocument predicates without an inclusion projection.

## 0.54.1

### Patch Changes

- 0a76d53: Fix person merge preview failures on GitHub issues by distinguishing stored document classes from mixins. Preserve separate mixin-owned references during impact counting, snapshot checks, and migration.

## 0.54.0

### Minor Changes

- de1a162: Add `move_document` (CLI `documents move`) to move a document, with its children, under another parent document in the same teamspace, or to the teamspace root with `parent: null`. The moved document is ranked last among its new siblings. Moving to the current parent is a no-op, and moving a document under itself or one of its descendants fails with `DocumentMoveCycleError`.

## 0.53.1

### Patch Changes

- 2eb1f04: Bundle Huly plugins so package installation no longer downloads unused Huly web UI dependencies.

## 0.53.1-next.0

### Patch Changes

- Bundle Huly plugins so package installation no longer downloads unused Huly web UI dependencies.

## 0.53.0

### Minor Changes

- Add an experimental shared resident backend for explicitly selected MCP stdio adapters, with compatible configuration matching, isolated client cancellation, bounded idle retirement, and no automatic replay after connection loss. Add CLI resident status and generation-scoped stop commands. The experimental resident path has Linux process and local-Huly validation; native macOS validation remains pending and Windows resident startup is unsupported.

  Expose issue `startDate` through create, update, and detail reads, including CLI `--start-date`. An omitted `startDate` is not written, preserving existing issue operations on older Huly models. Explicit start dates require a Huly server model that provides the field; null clears it. This adds the scheduling field without automatic dependency scheduling or rescheduling.

### Patch Changes

- Reduce the CLI bundle size with whitespace-only minification while preserving identifiers and command behavior. Use the same package build for local publication and CI certification.

## 0.52.0

### Minor Changes

- 2a6acb8: Add private token import, offline configuration status, explicit connection checks,
  and opt-in macOS Keychain/Linux Secret Service storage shared by CLI and stdio.

### Patch Changes

- 347b34b: Separate tool discovery from lazy handler loading, prewarm the stdio Huly model in the background, and list projects without waiting for the full model. Share initialization across concurrent callers and safely release clients that finish loading after shutdown.

## 0.51.1

### Patch Changes

- e5ac6ab: Keep Drive listing, item retrieval, and version history usable when Huly stores an empty file-version MIME type. Preserve file size and download URLs with an application/octet-stream fallback, and record the substitution in operator diagnostics without adding agent-facing warnings.

## 0.51.0

### Minor Changes

- 66a726e: Share saved local profiles between CLI and explicitly configured stdio MCP. Add CLI `--profile` / `HULY_PROFILE` selection, bind saved tokens to their login destination, and reject incomplete or conflicting credential overrides before forwarding secrets. Existing unbound tokens require another login; file defaults and environment-only/HTTP configuration remain supported.

### Patch Changes

- 2778036: Honor `DO_NOT_TRACK` to disable MCP and CLI usage analytics.
- ddb706f: Upgrade the Effect runtime, Node platform, and test integration to stable 4.0.0, migrate module imports, and preserve the MCP transport extension on the stable release.
- 890c41c: Explain cyclic issue-movement destinations before allocating numbers or sending writes, return the offending stable parent ID, and provide truthful source-project inspection hints for blocked moves. Include assigned component IDs and labels in issue details.

## 0.50.6

### Patch Changes

- bac8f0b: Upgrade the Effect 4 dependency cohort and replace the MCP SDK server with Effect
  AI transports while preserving MCP 2026 discovery and MCP 2025 compatibility.
  Retire the completed migration oracle and retain public schema contracts as
  regular regression tests.

## 0.50.5

### Patch Changes

- 6b3c563: Resolve collaborative-content endpoints from workspace selection when provided, retaining the global Huly configuration fallback. This enables connection and document operations on Intabia deployments that omit COLLABORATOR_URL and returns a typed error for invalid endpoint discovery.
- b2f23e8: Remove the retired hosted-service announcement from MCP initialization, tool results, connection diagnostics, and documentation. Use deployment-neutral example URLs and connection guidance.

## 0.50.4

### Patch Changes

- Update the shared Huly client runtime to publish typed lifecycle observations without importing Quint's generated test client. Remove the unused process-client priming API.

  Strengthen packed CLI integration checks with isolated HR fixtures, typed invitation cleanup, explicit CLI timeouts, and preserved subprocess diagnostics.

## 0.50.3

### Patch Changes

- 16def7d: Report the underlying operation as `tool_name` in tool telemetry, and add `call_path` (`direct` or `invoke_tool`) to record how the caller reached it. Since `invoke_tool` is a dispatcher that exists to work around client tool-count limits, a dispatched call and a direct call to the same operation now share one `tool_name`. Replaces `operation_name`.

## 0.50.2

### Patch Changes

- 73fa58b: Add operation_name to tool telemetry so proxy calls can be attributed to their underlying operation while preserving tool_name and event counts. Direct MCP and CLI calls also include operation_name.

## 0.50.1

### Patch Changes

- 4e62687: Fix bundled OfficeSettings plugin interop and reject cross-platform integration dependency trees before fixture writes.

## 0.50.0

### Minor Changes

- f74bf0c: Add Candidate custom-field workflows, document-attached ToDos, Calendar settings, virtual-office Floor and Room administration, and native meeting-room composition for events and schedules. Harden person merges and live integration coverage for the expanded operations.

## 0.49.0

### Minor Changes

- 8006570: Add exact-locator employee creation, promotion, invitation and reinvitation, inactive lifecycle discovery, and guarded deactivate/kick administration. Employee preparation commits as one checked transaction, resend roles remain consistent with the Employee model, and partial invitation or kick failures report completed changes with safe recovery guidance.
- 8f77919: Add workflow-validated funnel get, create, update, archive, and cleanup-safe delete operations with exact locators and impact reporting.
- 9e49f27: Add complete public-holiday administration and inherited, paginated HR schedule, table, and summary reports.
- 73b9b41: Add human-readable HR request-type discovery and complete request, comment, attachment, and pagination workflows.
- 1cd1d2b: Expose stable Contact Employee fields and an idempotent `set_employee_position` mutation with exact employee locators and explicit clear semantics through MCP and CLI.
- deab41a: Add exact lead comments, attachments, labels, and friendly generic-relation endpoints, and expose remaining stable Lead fields.
- 187d0d1: Add workflow-aware native Lead update, move, impact-safe delete, and idempotent person Customer promotion operations with exact locators.
- 36c80bf: Add explicit source/survivor person merge previews and token-confirmed execution that binds canonical affected document IDs, write-routing fields, and reference values, rejects snapshot drift before writing, preserves Huly person references, and reports unsupported scalar-field migration.
- f4e82d8: Add exact-locator person identity/profile administration, safe social-identity projection repair, and first-class person notes and attachments.
- 7254a4f: Add path-aware HR department administration and authoritative Staff department assignment.

## 0.48.3

### Patch Changes

- 1136846: Allow direct issue create, update, and list assignee inputs to resolve exact agent UserProfile titles to their linked Person. Correct generated CLI pattern guidance so constraints from only one union branch are not presented as universal.

## 0.48.2

### Patch Changes

- 1533987: Complete the direct Effect 4.0.0-rc.108 cutover with certified MCP, HTTP, CLI, schema, lifecycle, package, and local-Huly parity. The supported Node.js floor is now `>=22.19.0`; releases remain reproducibly built and certified on Node 22.22.2 and 24.15.0. No MCP wire or CLI command contract changes are intended. This remains a patch release because it completes the already-announced release-candidate migration while preserving those public contracts.

## 0.48.1

### Patch Changes

- 16d9cb2: Rank exact Huly class discovery matches before applying result limits, and allow generic typed-space creation when Huly's role collection counter is stale but the role and assignment metadata are consistent.

## 0.48.0

### Minor Changes

- d10dffd: Add Effect CLI authentication and profile commands, stable structured failures, terminal-aware
  catalog rendering, and a generated installable agent skill.

## 0.47.3

### Patch Changes

- c13e9f1: Make CLI help progressive and terminal-safe, and improve package discovery metadata for self-hosted Huly automation and AI-agent workflows.

## 0.47.2

### Patch Changes

- 9f20cab: Improve CLI search discovery with a dedicated website, focused usage guides, richer npm keywords, and stronger links between documentation surfaces.

## 0.47.1

### Patch Changes

- 8488ab2: Present Huly CLI as a feature-complete command-line interface with full Huly operation parity, clearer installation and automation guidance, package trust metadata, and an approachable generated command reference.

## 0.47.0

### Minor Changes

- 041b76d: Expose all 522 shared Huly operations through 522 native CLI routes with generated schema-aware help, structured and file-backed input, binary/image output, agent-visible warnings, and typed errors. Consequential actions now require `--yes`; behavior/risk coverage, generated documentation, and packed-package dependency closure are permanent release gates.

  The parity boundary is the shared Huly operation registry. JSON-RPC discovery, MCP resources/prompts, proxy discovery, MCP toolsets, and MCP multimodal envelopes remain protocol-only; the CLI provides native help, flags and ordered JSON sources, terminal/file rendering, warning output, and binary/image file output instead.

  Release evidence: `pnpm check-all` passed; the packed CLI live behavior/risk suite passed against local Huly; the full MCP suite and its packed-CLI mirror each passed the same 1,095 tests with 0 failures and 27 intentional skips; fresh tarballs installed and passed smoke tests with both pnpm and npm; and the packed 522-route CLI passed on Node 20, 22, 24, and 26.

- 7367dcc: Add human-oriented document and Planner ToDo label tools that hide raw tag target classes, object classes, spaces, and collection fields while preserving generic tag tools as the SDK-level fallback.
- a53f5e8: Discover read-only Workbench application and navigation declarations by human URL alias, including caller-scoped hidden preference state, without exposing private browser-local tabs or widget internals.
- 7a71c3e: Add read-only Huly Mail thread metadata discovery with human-resolved spaces, neutral channel titles, and bounded child subject summaries through both MCP and CLI.
- 0677da4: Add read-only support-system discovery and authenticated-account stored widget status, with explicit missing and ambiguous setup states and no provider-freshness or message-content claim.
- b51b017: Read persisted legacy Telegram contact-channel messages by exact stored value or stable Huly ID, with Markdown content and explicit model/channel unavailability while keeping sends and provider-freshness claims unsupported.

## 0.46.1

### Patch Changes

- cc387f9: Declare the Gmail plugin runtime dependency so packed CLI installations can start successfully.

## 0.46.0

### Minor Changes

- 29a2b13: Add an explicit Gmail/Telegram message compatibility assessment. Gmail reports `supported=false` because Huly does not expose the live deployment-wide writer version needed to distinguish current v1 records from stale data after a v2 upgrade; Telegram remains unsupported without a compatible published package.
- 6dfa416: Add locator-backed pinned channel and direct-message workflows, plus explicit unsupported results for channel request-access and browser-only translation.
- 3dc27ca: Add guarded Huly enum and custom-attribute model administration with name-aware resolution, reference checks, and safe hide/unhide support.
- 798c2b2: Add guarded permission definitions, typed-space role definition writes, and class collaborator metadata administration with clear-name resolution and local-Huly lifecycle coverage.
- bd19f35: Add generic workflow status and status-category CRUD tools with relationship-aware resolution and lifecycle safeguards.
- cec66fb: Add guarded Sequence and CustomSequence administration with atomic retry protection, identifier resolution, and local-Huly rollback coverage.
- a9436d0: Add metadata-gated generic typed-space creation and global space-admin discovery and replacement tools.

## 0.45.0

### Minor Changes

- e8dc993: Clarify upload source locations across file tools and add `read_attachment_content`, which returns supported images as a single MCP image block through native and proxy invocation with metadata-only structured content, bounded storage reads, redacted failures, CLI image descriptors, and a 4 MiB safety limit.
- d38cf78: Add complete card-comment CRUD with friendly card-space and card locators, compatible Huly-native comment reads, markdown native-reference preservation, pagination, and actionable not-found errors.
- bb3044d: Expose coherent card version metadata and truthful, deterministic, read-only card version history.

### Patch Changes

- 9553bc7: Parse date custom-field inputs into finite Unix-millisecond values before Huly writes, with strict documented ISO calendar-date and epoch-millisecond forms plus actionable typed failures for invalid values.

## 0.44.0

### Minor Changes

- 0befdbe: Publish the first standalone Huly CLI package backed by the shared operation registry.

### Patch Changes

- 2e060eb: Add optional CLI telemetry and tag PostHog events with package/surface discriminators.
